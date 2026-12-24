import type {
  CollectedScad,
  CollectScadOptions,
  Diagnostic,
  ScadFile,
  ScadFileReader,
  ScadLimitExceeded,
  ScadReference,
  UnresolvedScadReference,
} from '../types';
import {
  formatPath,
  normalizeVirtualPath,
  parentOf,
  parseAbsolutePath,
  relativeTo,
  resolveReference,
  utf8Length,
  type AbsolutePath,
} from './paths';
import { scanReferences, type ScannedReference } from './scanReferences';

const DEFAULT_MAX_FILES = 1000;
const DEFAULT_MAX_BYTES = 64 * 1024 * 1024;

type Content = string | Uint8Array;

interface CollectedFile {
  path: AbsolutePath;
  content: Content;
  /** SCAD files are text and scanned; data files are kept as read. */
  isScad: boolean;
  edges: Edge[];
}

interface Edge {
  from: string;
  scanned: ScannedReference;
  location: ScadReference;
  target?: string;
}

/**
 * Collects a SCAD entry file and every file it uses through `use`, `include`, `import` and
 * `surface`, and lays them out in a virtual filesystem that preserves their arrangement.
 */
export async function collectScadFiles(
  entryPath: string,
  readFile: ScadFileReader,
  options: CollectScadOptions = {},
): Promise<CollectedScad> {
  const entry = requireAbsolute(entryPath, 'entryPath');
  const libraries = (options.libraryPaths ?? []).map((path) => requireAbsolute(path, 'libraryPaths'));
  const projectRoot = requireVirtualRoot(options.projectRoot ?? '/project', 'projectRoot');
  const libraryRoot = requireVirtualRoot(options.libraryRoot ?? '/libraries', 'libraryRoot');
  if (projectRoot === libraryRoot || projectRoot.startsWith(`${libraryRoot}/`) || libraryRoot.startsWith(`${projectRoot}/`)) {
    throw new TypeError('projectRoot and libraryRoot must not contain each other.');
  }
  const maxFiles = options.maxFiles ?? DEFAULT_MAX_FILES;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;

  const reads = new Map<string, Promise<Content | undefined>>();
  const read = (path: string) => {
    let pending = reads.get(path);
    if (!pending) {
      pending = readFile(path);
      reads.set(path, pending);
    }
    return pending;
  };

  const entryKey = formatPath(entry);
  const entryContent = await read(entryKey);
  if (entryContent === undefined) throw new Error(`Entry file not found: ${entryKey}`);

  const files = new Map<string, CollectedFile>();
  const missing: ScadReference[] = [];
  const unresolved: UnresolvedScadReference[] = [];
  let limitExceeded: ScadLimitExceeded | undefined;
  let totalBytes = 0;

  const addScad = (path: AbsolutePath, content: Content) => {
    const text = typeof content === 'string' ? content : new TextDecoder().decode(content);
    const key = formatPath(path);
    const file: CollectedFile = { path, content: text, isScad: true, edges: [] };
    file.edges = scanReferences(text).map((scanned) => ({
      from: key,
      scanned,
      location: { from: key, line: scanned.line, column: scanned.column, reference: scanned.reference },
    }));
    files.set(key, file);
    return file;
  };

  totalBytes += sizeOf(entryContent);
  let wave = [addScad(entry, entryContent)];

  while (wave.length > 0 && !limitExceeded) {
    const edges = wave.flatMap((file) => file.edges.map((edge) => ({ edge, file })));
    const resolved = await Promise.all(
      edges.map(({ edge, file }) => (edge.scanned.problem ? undefined : locate(edge.scanned, file.path, entry, libraries, read))),
    );
    const next: CollectedFile[] = [];
    for (let i = 0; i < edges.length && !limitExceeded; i++) {
      const { edge } = edges[i];
      if (edge.scanned.problem) {
        unresolved.push({ ...edge.location, reason: edge.scanned.problem });
        continue;
      }
      const found = resolved[i];
      if (!found) {
        missing.push(edge.location);
        continue;
      }
      const key = formatPath(found.path);
      edge.target = key;
      const needsScad = edge.scanned.kind === 'use' || edge.scanned.kind === 'include';
      const existing = files.get(key);
      if (existing) {
        if (needsScad && !existing.isScad) next.push(addScad(existing.path, existing.content));
        continue;
      }
      const size = sizeOf(found.content);
      if (files.size + 1 > maxFiles) limitExceeded = { limit: 'maxFiles', max: maxFiles, reference: edge.location };
      else if (totalBytes + size > maxBytes) limitExceeded = { limit: 'maxBytes', max: maxBytes, reference: edge.location };
      if (limitExceeded) {
        edge.target = undefined;
        break;
      }
      totalBytes += size;
      if (needsScad) next.push(addScad(found.path, found.content));
      else files.set(key, { path: found.path, content: found.content, isScad: false, edges: [] });
    }
    wave = next;
  }

  const layout = layOut(files, libraries, projectRoot, libraryRoot);
  const mainPath = layout.get(entryKey)!;
  const virtualPaths = new Set(layout.values());
  for (const file of files.values()) {
    const from = layout.get(formatPath(file.path));
    if (from === undefined) continue;
    for (const edge of file.edges) {
      if (edge.target === undefined) continue;
      const expected = layout.get(edge.target);
      if (expected === undefined || lookUpVirtual(edge.scanned, from, mainPath, libraryRoot, virtualPaths) !== expected) {
        unresolved.push({ ...edge.location, reason: 'unmappable' });
      }
    }
  }

  const realPaths: Record<string, string> = {};
  const collected: ScadFile[] = [];
  for (const [real, virtual] of [...layout].sort(([, a], [, b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    realPaths[virtual] = real;
    if (virtual !== mainPath) collected.push({ path: virtual, content: files.get(real)!.content });
  }

  return {
    mainPath,
    source: files.get(entryKey)!.content as string,
    files: collected,
    realPaths,
    missing,
    unresolved,
    ...(limitExceeded ? { limitExceeded } : {}),
  };
}

/** Real path of a virtual path reported by an engine, or undefined if it was not collected. */
export function toRealPath(collected: Pick<CollectedScad, 'realPaths'>, virtualPath: string): string | undefined {
  const path = normalizeVirtualPath(virtualPath);
  return Object.prototype.hasOwnProperty.call(collected.realPaths, path) ? collected.realPaths[path] : undefined;
}

/** Copies of the diagnostics with virtual file paths replaced by real paths where known. */
export function mapDiagnosticPaths(diagnostics: readonly Diagnostic[], collected: Pick<CollectedScad, 'realPaths'>): Diagnostic[] {
  return diagnostics.map((diagnostic) => {
    const file = diagnostic.file === undefined ? undefined : toRealPath(collected, diagnostic.file);
    return file === undefined ? { ...diagnostic } : { ...diagnostic, file };
  });
}

/** Finds the file a reference points to on the real filesystem, using OpenSCAD's search order. */
async function locate(
  scanned: ScannedReference,
  from: AbsolutePath,
  entry: AbsolutePath,
  libraries: AbsolutePath[],
  read: (path: string) => Promise<Content | undefined>,
): Promise<{ path: AbsolutePath; content: Content } | undefined> {
  for (const candidate of candidates(scanned, from, entry, libraries)) {
    const content = await read(formatPath(candidate));
    if (content !== undefined) return { path: candidate, content };
  }
  return undefined;
}

function candidates(scanned: ScannedReference, from: AbsolutePath, entry: AbsolutePath, libraries: AbsolutePath[]): AbsolutePath[] {
  const absolute = parseAbsolutePath(scanned.reference);
  if (absolute) return [absolute];
  const fallbacks = scanned.kind === 'use' || scanned.kind === 'include' ? libraries : [parentOf(entry)];
  return [parentOf(from), ...fallbacks].map((directory) => resolveReference(directory, scanned.reference));
}

/** Assigns every collected file a virtual path; library files whose path is taken get none. */
function layOut(files: Map<string, CollectedFile>, libraries: AbsolutePath[], projectRoot: string, libraryRoot: string): Map<string, string> {
  const layout = new Map<string, string>();
  const taken = new Set<string>();
  const project: CollectedFile[] = [];
  for (const [key, file] of files) {
    const inLibrary = libraries.map((library) => relativeTo(file.path, library)).find((relative) => relative !== null);
    if (!inLibrary) {
      project.push(file);
      continue;
    }
    const virtual = `${libraryRoot}/${inLibrary.join('/')}`;
    if (taken.has(virtual)) continue;
    taken.add(virtual);
    layout.set(key, virtual);
  }

  const directories = project.map((file) => [...rootSegments(file.path.root), ...file.path.segments.slice(0, -1)]);
  const common = directories.reduce((prefix, directory) => {
    let n = 0;
    while (n < prefix.length && n < directory.length && prefix[n] === directory[n]) n++;
    return prefix.slice(0, n);
  }, directories[0] ?? []);
  for (const file of project) {
    const below = [...rootSegments(file.path.root), ...file.path.segments].slice(common.length);
    layout.set(formatPath(file.path), `${projectRoot}/${below.join('/')}`);
  }
  return layout;
}

/** A path root as leading segments, so files on different drives still get distinct paths. */
function rootSegments(root: string): string[] {
  return root === '/' ? [] : root.replace(/:/g, '').split('/').filter(Boolean);
}

/** What OpenSCAD would find for a reference inside the virtual filesystem. */
function lookUpVirtual(scanned: ScannedReference, from: string, mainPath: string, libraryRoot: string, existing: Set<string>): string | undefined {
  const reference = scanned.reference.replace(/\\/g, '/');
  if (reference.startsWith('/')) return existing.has(normalizeVirtualPath(reference)) ? normalizeVirtualPath(reference) : undefined;
  if (parseAbsolutePath(reference)) return undefined;
  const directory = (path: string) => path.slice(0, path.lastIndexOf('/'));
  const fallback = scanned.kind === 'use' || scanned.kind === 'include' ? libraryRoot : directory(mainPath);
  return [directory(from), fallback].map((base) => normalizeVirtualPath(`${base}/${reference}`)).find((path) => existing.has(path));
}

function requireAbsolute(path: string, name: string): AbsolutePath {
  const parsed = typeof path === 'string' ? parseAbsolutePath(path) : null;
  if (!parsed || (name === 'entryPath' && parsed.segments.length === 0)) {
    throw new TypeError(`${name} must be an absolute file path: ${String(path)}`);
  }
  return parsed;
}

function requireVirtualRoot(path: string, name: string): string {
  const normalized = normalizeVirtualPath(path);
  if (normalized === '/' || normalized === '/.scad-react' || normalized.startsWith('/.scad-react/')) {
    throw new TypeError(`${name} must be a directory below / other than /.scad-react: ${path}`);
  }
  return normalized;
}

function sizeOf(content: Content): number {
  return typeof content === 'string' ? utf8Length(content) : content.byteLength;
}
