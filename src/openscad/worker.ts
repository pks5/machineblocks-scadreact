import { parseOff } from '../mesh/parseOff';
import type { MeshModel, ScadFile } from '../types';
import type { ToWorker, WorkerResult } from './protocol';
import { runOpenScad, type OpenScadFactory } from './runOpenScad';

interface WorkerScope {
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null;
  postMessage(message: WorkerResult, transfer: Transferable[]): void;
}

const self = globalThis as unknown as WorkerScope;

let runtime: Promise<{ factory: OpenScadFactory; wasmModule: WebAssembly.Module; baseFiles: ScadFile[] }> | null = null;

self.onmessage = async (event: MessageEvent<ToWorker>) => {
  const message = event.data;
  if (message.type === 'init') {
    runtime = loadFactory(message.script).then((factory) => ({
      factory,
      wasmModule: message.wasmModule,
      baseFiles: message.baseFiles,
    }));
    return;
  }

  const started = performance.now();
  const reply = (result: Omit<WorkerResult, 'type' | 'id' | 'elapsedMs'>) => {
    const response: WorkerResult = { type: 'result', id: message.id, elapsedMs: performance.now() - started, ...result };
    self.postMessage(response, result.model ? transferablesOf(result.model) : []);
  };

  try {
    if (!runtime) throw new Error('Worker used before initialization');
    const { factory, wasmModule, baseFiles } = await runtime;
    const outcome = await runOpenScad(factory, wasmModule, baseFiles, message.invocation);
    let model: MeshModel | null = null;
    let failure = outcome.failure;
    if (outcome.output !== null) {
      try {
        model = parseOff(outcome.output);
      } catch (error) {
        failure = `Could not read OpenSCAD output: ${(error as Error).message}`;
      }
    }
    reply({ exitCode: outcome.exitCode, log: outcome.log, model, failure });
  } catch (error) {
    reply({ exitCode: null, log: [], model: null, failure: error instanceof Error ? error.message : String(error) });
  }
};

async function loadFactory(script: string): Promise<OpenScadFactory> {
  const url = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
  try {
    const module = await import(/* @vite-ignore */ url);
    if (typeof module.default !== 'function') throw new Error('The OpenSCAD script has no default export');
    return module.default as OpenScadFactory;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function transferablesOf(model: MeshModel): ArrayBuffer[] {
  return [model.positions, model.normals, model.colors, model.indices]
    .filter((array): array is Float32Array | Uint32Array => array !== undefined)
    .map((array) => array.buffer as ArrayBuffer);
}
