import type { LogEntry, MeshModel, ScadFile } from '../types';
import type { Invocation } from './invocation';

export type ToWorker =
  | { type: 'init'; script: string; wasmModule: WebAssembly.Module; baseFiles: ScadFile[] }
  | { type: 'run'; id: number; invocation: Invocation };

export interface WorkerResult {
  type: 'result';
  id: number;
  exitCode: number | null;
  log: LogEntry[];
  model: MeshModel | null;
  failure?: string;
  elapsedMs: number;
}
