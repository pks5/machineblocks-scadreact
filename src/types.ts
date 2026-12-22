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

/** Interchangeable engine that turns SCAD source into a mesh. */
export interface ScadRenderer {
  /** Rejects with `ScadRenderError` on failure and with an `AbortError` when cancelled. */
  render(request: RenderRequest, options?: RenderOptions): Promise<RenderResult>;
  /** Cancels all work and releases all resources. Idempotent. */
  dispose(): void;
}
