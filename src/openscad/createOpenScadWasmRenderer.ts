import { createAbortError, ScadRenderError } from '../errors';
import type { Diagnostic, RenderOptions, RenderRequest, RenderResult, ScadFile, ScadRenderer } from '../types';
import { extractDiagnostics } from './diagnostics';
import { buildInvocation, normalizePath, type Invocation } from './invocation';
import type { ToWorker, WorkerResult } from './protocol';
import { loadOpenScadRuntime } from './runtime';
import OpenScadWorker from './worker?worker&inline';

export interface OpenScadWasmRendererOptions {
  /** URL of the official, unmodified `openscad.js` loader. */
  scriptUrl: string | URL;
  /** URL of the matching, unmodified `openscad.wasm`. */
  wasmUrl: string | URL;
  /** Files present in every render (fonts, shared libraries). */
  baseFiles?: readonly ScadFile[];
  /** OpenSCAD geometry backend. Default: `manifold`. */
  backend?: string;
  /** Additional command-line arguments for every invocation. */
  extraArgs?: readonly string[];
}

interface Job {
  id: number;
  invocation: Invocation;
  sentToWorker: boolean;
  resolve(result: RenderResult): void;
  reject(error: unknown): void;
  detach(): void;
}

/**
 * Creates a renderer that runs OpenSCAD in a dedicated Web Worker. Renders are processed
 * one at a time; aborting a running render terminates the worker.
 */
export function createOpenScadWasmRenderer(options: OpenScadWasmRendererOptions): ScadRenderer {
  if (!options?.scriptUrl || !options?.wasmUrl) {
    throw new TypeError('createOpenScadWasmRenderer requires scriptUrl and wasmUrl');
  }
  const settings = { backend: options.backend ?? 'manifold', extraArgs: options.extraArgs ?? [] };
  const baseFiles = (options.baseFiles ?? []).map((file) => ({ path: normalizePath(file.path), content: file.content }));

  let worker: Worker | null = null;
  let disposed = false;
  let nextId = 1;
  let active: Job | null = null;
  const queue: Job[] = [];

  const post = (message: ToWorker) => worker!.postMessage(message);

  function stopWorker(): void {
    worker?.terminate();
    worker = null;
  }

  function complete(job: Job): void {
    job.detach();
    if (active === job) active = null;
  }

  async function processNext(): Promise<void> {
    if (active || disposed) return;
    const job = queue.shift();
    if (!job) return;
    active = job;

    let runtime;
    try {
      runtime = await loadOpenScadRuntime(options.scriptUrl, options.wasmUrl);
    } catch (error) {
      if (active !== job) return;
      complete(job);
      job.reject(new ScadRenderError(`Failed to load the OpenSCAD runtime: ${(error as Error).message}`));
      void processNext();
      return;
    }
    if (active !== job) return;

    if (!worker) {
      worker = new OpenScadWorker();
      worker.onmessage = handleResult;
      worker.onerror = handleWorkerError;
      post({ type: 'init', script: runtime.script, wasmModule: runtime.wasmModule, baseFiles });
    }
    job.sentToWorker = true;
    post({ type: 'run', id: job.id, invocation: job.invocation });
  }

  function handleResult(event: MessageEvent<WorkerResult>): void {
    const job = active;
    if (!job || event.data.id !== job.id) return;
    complete(job);
    settle(job, event.data);
    void processNext();
  }

  function handleWorkerError(event: ErrorEvent): void {
    event.preventDefault();
    const job = active;
    stopWorker();
    if (job) {
      complete(job);
      job.reject(new ScadRenderError(`The OpenSCAD worker failed: ${event.message || 'unknown error'}`));
    }
    void processNext();
  }

  function cancel(job: Job): void {
    const queued = queue.indexOf(job);
    if (queued >= 0) {
      queue.splice(queued, 1);
    } else if (active === job) {
      if (job.sentToWorker) stopWorker();
    } else {
      return;
    }
    complete(job);
    job.reject(createAbortError());
    void processNext();
  }

  return {
    render(request: RenderRequest, renderOptions: RenderOptions = {}): Promise<RenderResult> {
      const { signal } = renderOptions;
      if (disposed || signal?.aborted) return Promise.reject(createAbortError());
      let invocation: Invocation;
      try {
        invocation = buildInvocation(request, settings);
      } catch (error) {
        return Promise.reject(error);
      }
      return new Promise<RenderResult>((resolve, reject) => {
        const onAbort = () => cancel(job);
        const job: Job = {
          id: nextId++,
          invocation,
          sentToWorker: false,
          resolve,
          reject,
          detach: () => signal?.removeEventListener('abort', onAbort),
        };
        signal?.addEventListener('abort', onAbort, { once: true });
        queue.push(job);
        void processNext();
      });
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      stopWorker();
      const pending = active ? [active, ...queue] : [...queue];
      active = null;
      queue.length = 0;
      for (const job of pending) {
        job.detach();
        job.reject(createAbortError());
      }
    },
  };
}

function settle(job: Job, result: WorkerResult): void {
  const diagnostics = extractDiagnostics(result.log);
  if (result.failure) diagnostics.push({ severity: 'error', message: result.failure });
  if (!diagnostics.some(isError)) {
    if (result.exitCode !== 0 && result.exitCode !== null) {
      diagnostics.push({ severity: 'error', message: `OpenSCAD exited with code ${result.exitCode}.` });
    } else if (!result.model) {
      diagnostics.push({ severity: 'error', message: 'OpenSCAD produced no geometry.' });
    } else if (result.model.positions.length === 0) {
      diagnostics.push({ severity: 'error', message: 'The model is empty.' });
    }
  }

  const errors = diagnostics.filter(isError);
  if (errors.length > 0 || !result.model) {
    job.reject(new ScadRenderError(formatErrorMessage(errors), diagnostics, result.log));
    return;
  }
  job.resolve({
    model: result.model,
    diagnostics,
    log: result.log,
    elapsedMs: result.elapsedMs,
  });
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
