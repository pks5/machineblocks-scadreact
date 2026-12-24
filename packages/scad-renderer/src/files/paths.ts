/** An absolute path split into its root (`/`, `C:/` or `//server/share/`) and segments. */
export interface AbsolutePath {
  root: string;
  segments: string[];
}

/** Parses an absolute POSIX, Windows drive or UNC path; `\` counts as separator. */
export function parseAbsolutePath(path: string): AbsolutePath | null {
  const slashed = path.replace(/\\/g, '/');
  const unc = /^\/\/([^/]+)\/([^/]+)(?:\/|$)/.exec(slashed);
  if (unc) return { root: `//${unc[1]}/${unc[2]}/`, segments: resolveSegments(slashed.slice(unc[0].length)) };
  const drive = /^[A-Za-z]:\//.exec(slashed);
  if (drive) return { root: drive[0], segments: resolveSegments(slashed.slice(3)) };
  if (slashed.startsWith('/')) return { root: '/', segments: resolveSegments(slashed) };
  return null;
}

export function formatPath({ root, segments }: AbsolutePath): string {
  return root + segments.join('/');
}

/** Resolves `.`, `..` and empty segments; `..` never leaves the root. */
export function resolveSegments(path: string): string[] {
  const segments: string[] = [];
  for (const segment of path.replace(/\\/g, '/').split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') segments.pop();
    else segments.push(segment);
  }
  return segments;
}

/** Resolves a reference against a directory, or returns it as is when it is absolute. */
export function resolveReference(directory: AbsolutePath, reference: string): AbsolutePath {
  return parseAbsolutePath(reference) ?? {
    root: directory.root,
    segments: resolveSegments([...directory.segments, reference.replace(/\\/g, '/')].join('/')),
  };
}

export function parentOf(path: AbsolutePath): AbsolutePath {
  return { root: path.root, segments: path.segments.slice(0, -1) };
}

/** Segments of `path` below `directory`, or null when it is not inside. */
export function relativeTo(path: AbsolutePath, directory: AbsolutePath): string[] | null {
  if (path.root !== directory.root || path.segments.length <= directory.segments.length) return null;
  for (let i = 0; i < directory.segments.length; i++) {
    if (path.segments[i] !== directory.segments[i]) return null;
  }
  return path.segments.slice(directory.segments.length);
}

/** Normalizes a virtual path the way engines do: absolute, `.` and `..` resolved. */
export function normalizeVirtualPath(path: string): string {
  return `/${resolveSegments(path).join('/')}`;
}

/** Number of bytes of a string in UTF-8. */
export function utf8Length(text: string): number {
  let length = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) length += 1;
    else if (code < 0x800) length += 2;
    else if (code >= 0xd800 && code < 0xdc00 && (text.charCodeAt(i + 1) & 0xfc00) === 0xdc00) {
      length += 4;
      i++;
    } else length += 3;
  }
  return length;
}
