import { ScadRenderError } from '../errors';
import type { Diagnostic, LogEntry, MeshModel, RenderResult } from '../types';
import { extractDiagnostics } from './diagnostics';

/** What an engine observed while running one OpenSCAD invocation. */
export interface OpenScadRun {
  /** Exit code of OpenSCAD, or null if it did not run to completion. */
  exitCode: number | null;
  log: LogEntry[];
  /** The parsed output file, or null if none was produced. */
  model: MeshModel | null;
  /** Engine-level failure, e.g. a crashed runtime or an unreadable output file. */
  failure?: string;
  elapsedMs: number;
}

/** Decides whether a run succeeded. Throws `ScadRenderError` if it did not. */
export function toRenderResult(run: OpenScadRun): RenderResult {
  const diagnostics = extractDiagnostics(run.log);
  if (run.failure) diagnostics.push({ severity: 'error', message: run.failure });
  if (!diagnostics.some(isError)) {
    if (run.exitCode !== 0 && run.exitCode !== null) {
      diagnostics.push({ severity: 'error', message: `OpenSCAD exited with code ${run.exitCode}.` });
    } else if (!run.model) {
      diagnostics.push({ severity: 'error', message: 'OpenSCAD produced no geometry.' });
    } else if (run.model.positions.length === 0) {
      diagnostics.push({ severity: 'error', message: 'The model is empty.' });
    }
  }

  const errors = diagnostics.filter(isError);
  if (errors.length > 0 || !run.model) {
    throw new ScadRenderError(formatErrorMessage(errors), diagnostics, run.log);
  }
  return { model: run.model, diagnostics, log: run.log, elapsedMs: run.elapsedMs };
}

function isError(diagnostic: Diagnostic): boolean {
  return diagnostic.severity === 'error';
}

function formatErrorMessage(errors: Diagnostic[]): string {
  const [first] = errors;
  const location = first.file ? `${first.file}${first.line ? `:${first.line}` : ''}: ` : '';
  const more = errors.length > 1 ? ` (and ${errors.length - 1} more)` : '';
  return `${location}${first.message}${more}`;
}
