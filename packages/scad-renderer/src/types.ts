/** A file placed into the renderer's virtual filesystem. */
export interface ScadFile {
  /** Virtual filesystem path. Relative paths resolve against `/`. */
  path: string;
  content: string | Uint8Array;
}

/** A value assignable to an OpenSCAD variable. `null` maps to `undef`. */
export type ScadValue = number | boolean | string | null | readonly ScadValue[];

/** Customizer parameter file in OpenSCAD's JSON format. */
export interface ScadPresetFile {
  parameterSets: Record<string, Record<string, unknown>>;
  fileFormatVersion?: string;
}

export interface RenderRequest {
  /** SCAD source of the main file. */
  source: string;
  /** Virtual path of the main file. Default: `/main.scad`. */
  mainPath?: string;
  /** Additional files (libraries, includes, imports). */
  files?: readonly ScadFile[];
  /** Customizer parameter file, as JSON text or parsed object. */
  presetFile?: string | ScadPresetFile;
  /** Parameter set within `presetFile`. Unknown names are an error. */
  presetName?: string;
  /** Variable overrides (`-D`). Values from the selected parameter set take precedence. */
  defines?: Readonly<Record<string, ScadValue>>;
  /** Value of `$preview`. Default: false. */
  preview?: boolean;
}

export interface RenderOptions {
  signal?: AbortSignal;
}

export type DiagnosticSeverity = 'error' | 'warning' | 'info';

export interface Diagnostic {
  severity: DiagnosticSeverity;
  message: string;
  file?: string;
  line?: number;
}

export interface LogEntry {
  stream: 'stdout' | 'stderr';
  text: string;
}

/**
 * Triangle mesh in a right-handed, Z-up coordinate system.
 * Without `indices`, `positions` holds non-indexed triangles (9 floats each).
 */
export interface MeshModel {
  positions: Float32Array;
  indices?: Uint32Array;
  /** RGBA per vertex, components in 0..1, sRGB color space. */
  colors?: Float32Array;
  normals?: Float32Array;
}

export interface RenderResult {
  model: MeshModel;
  /** Warnings and informational messages; never contains errors. */
  diagnostics: Diagnostic[];
  log: LogEntry[];
  elapsedMs: number;
}

/** Reads a file by real absolute path (`/` separators). `undefined` means it does not exist. */
export type ScadFileReader = (path: string) => Promise<string | Uint8Array | undefined>;

export interface CollectScadOptions {
  /** Library directories searched after the including file's directory (`OPENSCADPATH`). */
  libraryPaths?: readonly string[];
  /** Maximum number of files, including the entry file. Default: 1000. */
  maxFiles?: number;
  /** Maximum total size in bytes (text as UTF-8), including the entry file. Default: 64 MiB. */
  maxBytes?: number;
  /** Virtual directory of the project tree. Default: `/project`. */
  projectRoot?: string;
  /** Virtual directory of the files found in `libraryPaths`. Default: `/libraries`. */
  libraryRoot?: string;
}

/** A `use`, `include`, `import` or `surface` reference in a real file. */
export interface ScadReference {
  /** Real path of the file containing the reference. */
  from: string;
  /** 1-based line of the referenced path or argument expression. */
  line: number;
  /** 1-based column (UTF-16 code units) of the referenced path or argument expression. */
  column: number;
  /** The path as written (escapes decoded), or the source text of a non-literal argument. */
  reference: string;
}

export type UnresolvedReason = 'dynamic' | 'malformed' | 'unmappable';

export interface UnresolvedScadReference extends ScadReference {
  reason: UnresolvedReason;
}

export interface ScadLimitExceeded {
  limit: 'maxFiles' | 'maxBytes';
  max: number;
  /** The reference whose file would have exceeded the limit. */
  reference: ScadReference;
}

/** An entry file and all files it uses, laid out in the virtual filesystem. */
export interface CollectedScad {
  mainPath: string;
  source: string;
  /** All other files, sorted by virtual path. */
  files: ScadFile[];
  /** Real path by virtual path, including `mainPath`. */
  realPaths: Record<string, string>;
  /** Literal references whose file was not found. */
  missing: ScadReference[];
  unresolved: UnresolvedScadReference[];
  /** Set when a limit stopped collection; `files` is then incomplete. */
  limitExceeded?: ScadLimitExceeded;
}

export interface SerializeStlOptions {
  /** Default: `'binary'`. */
  format?: 'binary' | 'ascii';
  /** ASCII: solid name. Binary: header text (ASCII, up to 80 bytes). */
  name?: string;
}

/** Metadata names defined by the 3MF Core Specification. */
export type ThreeMfMetadataName =
  | 'Title'
  | 'Designer'
  | 'Description'
  | 'Copyright'
  | 'LicenseTerms'
  | 'Rating'
  | 'CreationDate'
  | 'ModificationDate'
  | 'Application';

export interface Serialize3mfOptions {
  /** `name` attribute of the mesh object. */
  objectName?: string;
  /** Shorthand for `metadata.Title`. */
  title?: string;
  metadata?: Partial<Record<ThreeMfMetadataName, string>>;
}

/** Interchangeable engine that turns SCAD source into a mesh. */
export interface ScadRenderer {
  /** Rejects with `ScadRenderError` on failure and with an `AbortError` when cancelled. */
  render(request: RenderRequest, options?: RenderOptions): Promise<RenderResult>;
  /** Cancels all work and releases all resources. Idempotent. */
  dispose(): void;
}
