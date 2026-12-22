import type { ScadFile } from '@machineblocks/scad-renderer';
import type { Invocation, OpenScadRun } from '@machineblocks/scad-renderer/cli';

export type ToWorker =
  | { type: 'init'; script: string; wasmModule: WebAssembly.Module; baseFiles: ScadFile[] }
  | { type: 'run'; id: number; invocation: Invocation };

export interface WorkerResult extends OpenScadRun {
  type: 'result';
  id: number;
}
