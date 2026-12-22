import type { Diagnostic, LogEntry } from './types';

export class ScadRenderError extends Error {
  readonly diagnostics: Diagnostic[];
  readonly log: LogEntry[];

  constructor(message: string, diagnostics: Diagnostic[] = [], log: LogEntry[] = []) {
    super(message);
    this.name = 'ScadRenderError';
    this.diagnostics = diagnostics.length > 0 ? diagnostics : [{ severity: 'error', message }];
    this.log = log;
  }
}

export function createAbortError(): DOMException {
  return new DOMException('The render was aborted.', 'AbortError');
}

export function isAbortError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError';
}

export function toScadRenderError(error: unknown): ScadRenderError {
  if (error instanceof ScadRenderError) return error;
  return new ScadRenderError(error instanceof Error ? error.message : String(error));
}
