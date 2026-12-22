import type { Diagnostic, DiagnosticSeverity, LogEntry } from '../types';

const SEVERITY_PREFIXES: [string, DiagnosticSeverity][] = [
  ['ERROR:', 'error'],
  ['WARNING:', 'warning'],
  ['DEPRECATED:', 'warning'],
  ['TRACE:', 'info'],
];

const NOT_3D = 'Current top level object is not a 3D object.';
const EMPTY = 'Current top level object is empty.';

/** Extracts structured diagnostics from OpenSCAD console output. */
export function extractDiagnostics(log: readonly LogEntry[]): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  for (const { text } of log) {
    const line = text.trim();
    if (line === NOT_3D) {
      diagnostics.push({ severity: 'error', message: 'The top-level object is not 3D. Only 3D models can be displayed.' });
      continue;
    }
    if (line === EMPTY) {
      diagnostics.push({ severity: 'error', message: 'The model is empty.' });
      continue;
    }
    const prefix = SEVERITY_PREFIXES.find(([p]) => line.startsWith(p));
    if (prefix) diagnostics.push({ severity: prefix[1], ...splitLocation(line.slice(prefix[0].length).trim()) });
  }
  return diagnostics;
}

/**
 * Separates a source location from a message. OpenSCAD reports locations as
 * `<message> in file <path>, line <n>` or `<message> in file "<path>", line <n>: <detail>`.
 */
function splitLocation(text: string): Pick<Diagnostic, 'message' | 'file' | 'line'> {
  const match = /^(.*?),?\s*in file "?([^",]+?)"?,\s*line (\d+)\.?(?::\s*(.*))?$/.exec(text);
  if (!match) return { message: text };
  const [, head, file, line, tail] = match;
  const message = [head.trim(), tail?.trim()].filter(Boolean).join(': ');
  return { message: message || text, file, line: Number(line) };
}
