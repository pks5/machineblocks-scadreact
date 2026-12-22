import { ScadRenderError } from '../errors';
import type { RenderRequest, ScadFile, ScadPresetFile, ScadValue } from '../types';

/** Directory for files the library itself writes into the virtual filesystem. */
const INTERNAL_DIR = '/.scad-react';
export const OUTPUT_PATH = `${INTERNAL_DIR}/output.off`;
const PRESET_PATH = `${INTERNAL_DIR}/presets.json`;

export interface Invocation {
  files: ScadFile[];
  args: string[];
  outputPath: string;
}

export interface InvocationSettings {
  backend: string;
  extraArgs: readonly string[];
}

/** Translates a request into OpenSCAD command-line arguments and input files. */
export function buildInvocation(request: RenderRequest, settings: InvocationSettings): Invocation {
  const mainPath = normalizePath(request.mainPath ?? '/main.scad');
  const files: ScadFile[] = [];
  for (const file of request.files ?? []) {
    const path = normalizePath(file.path);
    if (path !== mainPath) files.push({ path, content: file.content });
  }
  files.push({ path: mainPath, content: request.source });

  const args = [mainPath, '-o', OUTPUT_PATH, '--export-format=off', `--backend=${settings.backend}`];

  if (request.presetName !== undefined) {
    if (request.presetFile === undefined) {
      throw new ScadRenderError(`Parameter set "${request.presetName}" requested without a preset file.`);
    }
    const presets = parsePresetFile(request.presetFile);
    if (!Object.prototype.hasOwnProperty.call(presets.parameterSets, request.presetName)) {
      const available = Object.keys(presets.parameterSets).map((name) => `"${name}"`).join(', ') || 'none';
      throw new ScadRenderError(`Parameter set "${request.presetName}" not found in preset file (available: ${available}).`);
    }
    files.push({ path: PRESET_PATH, content: JSON.stringify(presets) });
    args.push('-p', PRESET_PATH, '-P', request.presetName);
  }

  if (request.preview) args.push('-D', '$preview=true');
  for (const [name, value] of Object.entries(request.defines ?? {})) {
    if (!/^\$?[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
      throw new ScadRenderError(`Invalid variable name "${name}" in defines.`);
    }
    args.push('-D', `${name}=${formatScadValue(value)}`);
  }
  args.push(...settings.extraArgs);

  return { files, args, outputPath: OUTPUT_PATH };
}

function parsePresetFile(presetFile: string | ScadPresetFile): ScadPresetFile {
  let parsed: unknown = presetFile;
  if (typeof presetFile === 'string') {
    try {
      parsed = JSON.parse(presetFile);
    } catch (error) {
      throw new ScadRenderError(`Preset file is not valid JSON: ${(error as Error).message}`);
    }
  }
  const sets = (parsed as Partial<ScadPresetFile> | null)?.parameterSets;
  if (typeof sets !== 'object' || sets === null) {
    throw new ScadRenderError('Preset file has no "parameterSets" object.');
  }
  return parsed as ScadPresetFile;
}

/** Formats a value as an OpenSCAD expression. */
export function formatScadValue(value: ScadValue): string {
  if (value === null) return 'undef';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new ScadRenderError(`Cannot pass non-finite number ${value} to OpenSCAD.`);
    return String(value);
  }
  if (typeof value === 'string') return JSON.stringify(value);
  return `[${value.map(formatScadValue).join(', ')}]`;
}

/** Makes a path absolute and resolves `.` and `..` segments. */
export function normalizePath(path: string): string {
  const segments: string[] = [];
  for (const segment of path.replace(/\\/g, '/').split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') segments.pop();
    else segments.push(segment);
  }
  if (segments.length === 0) throw new ScadRenderError(`Invalid file path "${path}".`);
  return `/${segments.join('/')}`;
}
