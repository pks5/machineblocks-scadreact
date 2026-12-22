import { describe, expect, it } from 'vitest';
import { toRenderResult, type OpenScadRun } from '../src/cli/outcome';
import { ScadRenderError } from '../src/errors';

const triangle = { positions: new Float32Array(9) };
const run = (overrides: Partial<OpenScadRun>): OpenScadRun => ({
  exitCode: 0,
  log: [],
  model: triangle,
  elapsedMs: 5,
  ...overrides,
});

function failure(overrides: Partial<OpenScadRun>): ScadRenderError {
  try {
    toRenderResult(run(overrides));
  } catch (error) {
    if (error instanceof ScadRenderError) return error;
    throw error;
  }
  throw new Error('expected the run to fail');
}

describe('toRenderResult', () => {
  it('returns the model with warnings', () => {
    const result = toRenderResult(run({ log: [{ stream: 'stderr', text: 'WARNING: Ignoring unknown variable "x"' }] }));
    expect(result.model).toBe(triangle);
    expect(result.diagnostics).toEqual([{ severity: 'warning', message: 'Ignoring unknown variable "x"' }]);
    expect(result.elapsedMs).toBe(5);
  });

  it('fails on reported errors with their location', () => {
    const error = failure({ exitCode: 1, model: null, log: [{ stream: 'stderr', text: 'ERROR: Parser error in file "/main.scad", line 2: syntax error' }] });
    expect(error.message).toBe('/main.scad:2: Parser error: syntax error');
    expect(error.diagnostics).toHaveLength(1);
  });

  it('adds a generic error when OpenSCAD reported none', () => {
    expect(failure({ exitCode: 1, model: null }).message).toBe('OpenSCAD exited with code 1.');
    expect(failure({ model: null }).message).toBe('OpenSCAD produced no geometry.');
    expect(failure({ model: { positions: new Float32Array() } }).message).toBe('The model is empty.');
    expect(failure({ exitCode: null, model: null, failure: 'runtime crashed' }).message).toBe('runtime crashed');
  });
});
