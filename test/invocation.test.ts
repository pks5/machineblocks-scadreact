import { describe, expect, it } from 'vitest';
import { ScadRenderError } from '../src/errors';
import { extractDiagnostics } from '../src/openscad/diagnostics';
import { buildInvocation, formatScadValue, normalizePath, OUTPUT_PATH } from '../src/openscad/invocation';

const settings = { backend: 'manifold', extraArgs: [] };

describe('buildInvocation', () => {
  it('writes the main file and keeps additional file paths', () => {
    const invocation = buildInvocation(
      { source: 'cube(1);', mainPath: 'src/main.scad', files: [{ path: 'src/lib/a.scad', content: '' }] },
      settings,
    );
    expect(invocation.files.map((f) => f.path)).toEqual(['/src/lib/a.scad', '/src/main.scad']);
    expect(invocation.args.slice(0, 3)).toEqual(['/src/main.scad', '-o', OUTPUT_PATH]);
  });

  it('passes presets natively and rejects unknown parameter sets', () => {
    const presetFile = { parameterSets: { Big: { size: '30' } } };
    const invocation = buildInvocation({ source: '', presetFile, presetName: 'Big' }, settings);
    const p = invocation.args.indexOf('-p');
    expect(invocation.args.slice(p, p + 4)).toEqual(['-p', '/.scad-react/presets.json', '-P', 'Big']);
    expect(() => buildInvocation({ source: '', presetFile, presetName: 'Huge' }, settings)).toThrow(/"Huge" not found.*"Big"/);
    expect(() => buildInvocation({ source: '', presetName: 'Big' }, settings)).toThrow(ScadRenderError);
    expect(() => buildInvocation({ source: '', presetFile: '{', presetName: 'Big' }, settings)).toThrow(/not valid JSON/);
  });

  it('formats defines and $preview', () => {
    const { args } = buildInvocation(
      { source: '', preview: true, defines: { a: 1.5, b: 'x"y', c: [true, null, [1]] } },
      settings,
    );
    expect(args).toContain('$preview=true');
    expect(args).toContain('a=1.5');
    expect(args).toContain('b="x\\"y"');
    expect(args).toContain('c=[true, undef, [1]]');
    expect(() => buildInvocation({ source: '', defines: { 'a;b': 1 } }, settings)).toThrow(/Invalid variable name/);
    expect(() => formatScadValue(Infinity)).toThrow();
  });

  it('normalizes paths', () => {
    expect(normalizePath('a/./b/../c.scad')).toBe('/a/c.scad');
    expect(normalizePath('\\x\\y.scad')).toBe('/x/y.scad');
  });
});

describe('extractDiagnostics', () => {
  it('classifies messages and extracts locations', () => {
    const diagnostics = extractDiagnostics([
      { stream: 'stderr', text: 'ERROR: Parser error: syntax error in file /src/m.scad, line 2' },
      { stream: 'stderr', text: 'WARNING: Ignoring unknown variable "x" in file main.scad, line 7' },
      { stream: 'stderr', text: 'ERROR: Parser error in file "/a b.scad", line 3: syntax error' },
      { stream: 'stderr', text: 'ECHO: 1' },
      { stream: 'stderr', text: 'Current top level object is not a 3D object.' },
    ]);
    expect(diagnostics).toEqual([
      { severity: 'error', message: 'Parser error: syntax error', file: '/src/m.scad', line: 2 },
      { severity: 'warning', message: 'Ignoring unknown variable "x"', file: 'main.scad', line: 7 },
      { severity: 'error', message: 'Parser error: syntax error', file: '/a b.scad', line: 3 },
      { severity: 'error', message: expect.stringMatching(/not 3D/) },
    ]);
  });
});
