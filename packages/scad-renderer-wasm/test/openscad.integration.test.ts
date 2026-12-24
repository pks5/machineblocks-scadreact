import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { collectScadFiles, mapDiagnosticPaths, parseOff, serializeStl, type RenderRequest, type ScadFile } from '@machineblocks/scad-renderer';
import { buildInvocation, extractDiagnostics } from '@machineblocks/scad-renderer/cli';
import { runOpenScad, type OpenScadFactory } from '../src/runOpenScad';

const RUNTIME = resolve(import.meta.dirname, '../../../demo/public/openscad-runtime');
const available = existsSync(resolve(RUNTIME, 'openscad.wasm'));

let factory: OpenScadFactory;
let wasmModule: WebAssembly.Module;

async function render(request: RenderRequest, baseFiles: ScadFile[] = []) {
  const outcome = await runOpenScad(factory, wasmModule, baseFiles, buildInvocation(request, { backend: 'manifold', extraArgs: [] }));
  const echoes = outcome.log.filter((l) => l.text.startsWith('ECHO:')).map((l) => l.text);
  return { ...outcome, echoes, diagnostics: extractDiagnostics(outcome.log), model: outcome.output ? parseOff(outcome.output) : null };
}

function bounds(positions: Float32Array) {
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) max[i % 3] = Math.max(max[i % 3], positions[i]);
  return max;
}

describe.skipIf(!available)('OpenSCAD WASM runtime (run `npm run fetch-openscad` first)', () => {
  beforeAll(async () => {
    factory = (await import(/* @vite-ignore */ pathToFileURL(resolve(RUNTIME, 'openscad.js')).href)).default;
    wasmModule = await WebAssembly.compile(await readFile(resolve(RUNTIME, 'openscad.wasm')));
  });

  it('renders a model to a mesh', async () => {
    const result = await render({ source: 'cube([10, 20, 30]);' });
    expect(result.exitCode).toBe(0);
    expect(bounds(result.model!.positions)).toEqual([10, 20, 30]);
  });

  const presetSource = 'size = 10; // [1:50]\nheight = 5;\necho(size = size, height = height);\ncube([size, size, height]);';
  const presetFile = JSON.stringify({
    parameterSets: { Big: { size: '30', height: '2' }, Small: { size: '3' } },
    fileFormatVersion: '1',
  });

  it('applies parameter sets natively', async () => {
    expect((await render({ source: presetSource, presetFile, presetName: 'Big' })).echoes).toEqual(['ECHO: size = 30, height = 2']);
    expect((await render({ source: presetSource, presetFile, presetName: 'Small' })).echoes).toEqual(['ECHO: size = 3, height = 5']);
  });

  it('gives parameter set values precedence over defines', async () => {
    const big = await render({ source: presetSource, presetFile, presetName: 'Big', defines: { height: 9 } });
    expect(big.echoes).toEqual(['ECHO: size = 30, height = 2']);
    const small = await render({ source: presetSource, presetFile, presetName: 'Small', defines: { height: 9 } });
    expect(small.echoes).toEqual(['ECHO: size = 3, height = 9']);
  });

  it('resolves include and use across directories', async () => {
    const result = await render({
      source: 'use <lib/part.scad>\ninclude <../shared/constants.scad>\npart(WIDTH);',
      mainPath: '/project/main.scad',
      files: [
        { path: '/project/lib/part.scad', content: 'module part(w) cube(w);' },
        { path: 'shared/constants.scad', content: 'WIDTH = 7;' },
      ],
    });
    expect(result.exitCode).toBe(0);
    expect(bounds(result.model!.positions)).toEqual([7, 7, 7]);
  });

  it('reports syntax errors with location', async () => {
    const result = await render({ source: 'cube(10;\n', mainPath: '/m.scad' });
    expect(result.exitCode).not.toBe(0);
    expect(result.diagnostics[0]).toMatchObject({ severity: 'error', file: '/m.scad', line: 1 });
  });

  it('reports 2D results and empty models', async () => {
    expect((await render({ source: 'square(3);' })).diagnostics.some((d) => /not 3D/.test(d.message))).toBe(true);
    const empty = await render({ source: 'echo("nothing");' });
    expect(empty.diagnostics.some((d) => d.severity === 'error') || empty.model?.positions.length === 0).toBe(true);
  });

  it('keeps colors and sets $preview', async () => {
    const result = await render({ source: 'echo(p = $preview); color([1, 0, 0]) cube(1);', preview: true });
    expect(result.echoes).toEqual(['ECHO: p = true']);
    expect(Array.from(result.model!.colors!.slice(0, 4))).toEqual([1, 0, 0, 1]);
  });

  it('provides base files to every render', async () => {
    const baseFiles = [{ path: '/libraries/shapes.scad', content: 'module box() cube(2);' }];
    const result = await render({ source: 'use </libraries/shapes.scad>\nbox();' }, baseFiles);
    expect(bounds(result.model!.positions)).toEqual([2, 2, 2]);
  });

  it('renders collected files, including library files, and maps diagnostics back', async () => {
    const stl = serializeStl({ positions: new Float32Array([0, 0, 0, 4, 0, 0, 0, 4, 0, 0, 0, 0, 0, 0, 4, 4, 0, 0, 0, 0, 0, 0, 4, 0, 0, 0, 4, 4, 0, 0, 0, 4, 0, 0, 0, 4]) });
    const disk: Record<string, string | Uint8Array> = {
      '/ws/models/a/main.scad': 'use <../../node_modules/core/block.scad>\nuse <bolts.scad>\nblock(); bolt();\n',
      '/ws/node_modules/core/block.scad': 'include <parts/size.scad>\nmodule block() { warn(); cube(SIZE); translate([20, 0, 0]) import("../meshes/tetra.stl"); }\n',
      '/ws/node_modules/core/parts/size.scad': 'SIZE = 3;\nmodule warn() echo(undefined_variable);\n',
      '/ws/node_modules/meshes/tetra.stl': stl,
      '/opt/openscad-libs/bolts.scad': 'module bolt() translate([0, 10, 0]) cube([1, 1, 5]);\n',
    };
    const collected = await collectScadFiles('/ws/models/a/main.scad', async (path) => disk[path], { libraryPaths: ['/opt/openscad-libs'] });
    expect(collected.missing).toEqual([]);
    expect(collected.unresolved).toEqual([]);

    const result = await render({ source: collected.source, mainPath: collected.mainPath, files: collected.files });
    expect(result.exitCode).toBe(0);
    expect(bounds(result.model!.positions)).toEqual([24, 11, 5]);
    const warning = result.diagnostics.find((d) => d.message.includes('undefined_variable'))!;
    expect(mapDiagnosticPaths([warning], collected)[0]).toMatchObject({ file: '/ws/node_modules/core/parts/size.scad', line: 2 });
  });

  it('reads STL written by serializeStl', async () => {
    const cube = (await render({ source: 'cube([1, 2, 3]);' })).model!;
    for (const format of ['binary', 'ascii'] as const) {
      const result = await render({ source: 'import("cube.stl");', mainPath: '/m.scad', files: [{ path: '/cube.stl', content: serializeStl(cube, { format }) }] });
      expect(result.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
      expect(bounds(result.model!.positions)).toEqual([1, 2, 3]);
    }
  });
});
