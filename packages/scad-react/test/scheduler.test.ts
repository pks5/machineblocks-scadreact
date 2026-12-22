import { describe, expect, it } from 'vitest';
import {
  createAbortError,
  type RenderOptions,
  type RenderRequest,
  type RenderResult,
  type ScadRenderer,
} from '@machineblocks/scad-renderer';
import { RenderScheduler } from '../src/preview/RenderScheduler';

interface Call {
  request: RenderRequest;
  signal?: AbortSignal;
  resolve(): void;
  reject(error: unknown): void;
}

function fakeRenderer() {
  const calls: Call[] = [];
  const renderer: ScadRenderer = {
    render(request: RenderRequest, options?: RenderOptions) {
      return new Promise<RenderResult>((resolve, reject) => {
        const result = { model: { positions: new Float32Array() }, diagnostics: [], log: [], elapsedMs: 0 };
        calls.push({ request, signal: options?.signal, resolve: () => resolve(result), reject });
        options?.signal?.addEventListener('abort', () => reject(createAbortError()));
      });
    },
    dispose() {},
  };
  return { renderer, calls };
}

function record(renderer: ScadRenderer) {
  const events: string[] = [];
  const scheduler = new RenderScheduler(renderer, {
    onStart: (request) => events.push(`start ${request.source}`),
    onResult: () => events.push('result'),
    onError: () => events.push('error'),
  });
  return { scheduler, events };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('RenderScheduler', () => {
  it('runs one render at a time and only the newest pending request next', async () => {
    const { renderer, calls } = fakeRenderer();
    const { scheduler, events } = record(renderer);
    scheduler.submit({ source: 'a' });
    scheduler.submit({ source: 'b' });
    scheduler.submit({ source: 'c' });
    expect(calls.map((c) => c.request.source)).toEqual(['a']);

    calls[0].resolve();
    await flush();
    expect(calls.map((c) => c.request.source)).toEqual(['a', 'c']);
    calls[1].resolve();
    await flush();
    expect(events).toEqual(['start a', 'result', 'start c', 'result']);
  });

  it('suppresses errors of outdated requests', async () => {
    const { renderer, calls } = fakeRenderer();
    const { scheduler, events } = record(renderer);
    scheduler.submit({ source: 'a' });
    scheduler.submit({ source: 'b' });
    calls[0].reject(new Error('broken'));
    await flush();
    calls[1].resolve();
    await flush();
    expect(events).toEqual(['start a', 'start b', 'result']);
  });

  it('clear suppresses the running result and drops pending work', async () => {
    const { renderer, calls } = fakeRenderer();
    const { scheduler, events } = record(renderer);
    scheduler.submit({ source: 'a' });
    scheduler.submit({ source: 'b' });
    scheduler.clear();
    calls[0].resolve();
    await flush();
    expect(calls).toHaveLength(1);
    expect(events).toEqual(['start a']);
  });

  it('dispose aborts the running render silently', async () => {
    const { renderer, calls } = fakeRenderer();
    const { scheduler, events } = record(renderer);
    scheduler.submit({ source: 'a' });
    scheduler.dispose();
    await flush();
    expect(calls[0].signal?.aborted).toBe(true);
    expect(events).toEqual(['start a']);
  });
});
