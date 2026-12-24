import { describe, expect, it } from 'vitest';
import { collectScadFiles, mapDiagnosticPaths, toRealPath } from '../src/files/collectScadFiles';
import { buildInvocation, normalizePath } from '../src/cli/invocation';
import type { ScadFileReader } from '../src/types';

function disk(files: Record<string, string | Uint8Array>) {
  const reads: string[] = [];
  const readFile: ScadFileReader = async (path) => {
    reads.push(path);
    return files[path];
  };
  return { readFile, reads };
}

const paths = (collected: { files: { path: string }[] }) => collected.files.map((file) => file.path);

describe('collectScadFiles', () => {
  it('follows nested use and include with relative paths above the entry directory', async () => {
    const { readFile, reads } = disk({
      '/ws/models/a/b/main.scad': 'use <../../../node_modules/@machineblocks/core/lib/block.scad>\nblock();\n',
      '/ws/node_modules/@machineblocks/core/lib/block.scad': 'include <parts/stud.scad>\nuse <../util.scad>\nmodule block() stud();\n',
      '/ws/node_modules/@machineblocks/core/lib/parts/stud.scad': 'module stud() cylinder(1);\n',
      '/ws/node_modules/@machineblocks/core/util.scad': 'function u() = 1;\n',
      '/ws/node_modules/@machineblocks/core/lib/unused.scad': 'module unused() {}\n',
    });
    const collected = await collectScadFiles('/ws/models/a/b/main.scad', readFile);

    expect(collected.mainPath).toBe('/project/models/a/b/main.scad');
    expect(collected.source).toContain('block();');
    expect(paths(collected)).toEqual([
      '/project/node_modules/@machineblocks/core/lib/block.scad',
      '/project/node_modules/@machineblocks/core/lib/parts/stud.scad',
      '/project/node_modules/@machineblocks/core/util.scad',
    ]);
    expect(collected.realPaths['/project/node_modules/@machineblocks/core/util.scad']).toBe('/ws/node_modules/@machineblocks/core/util.scad');
    expect(collected.missing).toEqual([]);
    expect(collected.unresolved).toEqual([]);
    expect(reads).not.toContain('/ws/node_modules/@machineblocks/core/lib/unused.scad');

    for (const path of [collected.mainPath, ...paths(collected)]) expect(normalizePath(path)).toBe(path);
    const invocation = buildInvocation({ ...collected }, { backend: 'manifold', extraArgs: [] });
    expect(invocation.files.map((file) => file.path)).toEqual([...paths(collected), collected.mainPath]);
  });

  it('searches libraryPaths after the including directory and keeps library-relative includes', async () => {
    const { readFile } = disk({
      '/home/me/project/main.scad': 'use <MCAD/gears.scad>\ninclude <local.scad>\n',
      '/home/me/project/local.scad': 'x = 1;\n',
      '/opt/libs/local.scad': 'shadowed = true;\n',
      '/home/me/openscad/MCAD/gears.scad': 'include <involute.scad>\nuse <../shared/util.scad>\n',
      '/home/me/openscad/MCAD/involute.scad': '',
      '/home/me/openscad/shared/util.scad': '',
    });
    const collected = await collectScadFiles('/home/me/project/main.scad', readFile, {
      libraryPaths: ['/opt/libs', '/home/me/openscad'],
    });

    expect(collected.mainPath).toBe('/project/main.scad');
    expect(paths(collected)).toEqual([
      '/libraries/MCAD/gears.scad',
      '/libraries/MCAD/involute.scad',
      '/libraries/shared/util.scad',
      '/project/local.scad',
    ]);
    expect(collected.realPaths['/project/local.scad']).toBe('/home/me/project/local.scad');
    expect(collected.unresolved).toEqual([]);
  });

  it('collects every file once despite cycles and repeated inclusion', async () => {
    const { readFile, reads } = disk({
      '/p/a.scad': 'include <b.scad>\nuse <c.scad>\ninclude <b.scad>\n',
      '/p/b.scad': 'include <a.scad>\nuse <c.scad>\n',
      '/p/c.scad': 'use <a.scad>\n',
    });
    const collected = await collectScadFiles('/p/a.scad', readFile);
    expect(paths(collected)).toEqual(['/project/b.scad', '/project/c.scad']);
    expect(new Set(reads).size).toBe(reads.length);
  });

  it('ignores references in comments and strings and finds the real ones', async () => {
    const source = [
      '// use <comment1.scad>',
      '/* include <comment2.scad>',
      '   import("comment3.stl"); */',
      'echo("use <string.scad>", "import(\\"string.stl\\")");',
      'myuse = 1; reuse <notalibrary.scad>',
      'module import() {}',
      'function surface(x) = x;',
      'use',
      '  <real.scad> include<also.scad>',
      'import(/* the file */ "part.stl", convexity = 3);',
      'surface(center = true, file = "height.dat");',
      'import(file="logo.svg");',
    ].join('\n');
    const { readFile, reads } = disk({
      '/p/main.scad': source,
      '/p/real.scad': '',
      '/p/also.scad': '',
      '/p/part.stl': new Uint8Array([1]),
      '/p/height.dat': '1 2\n3 4\n',
      '/p/logo.svg': '<svg/>',
    });
    const collected = await collectScadFiles('/p/main.scad', readFile);
    expect(paths(collected)).toEqual(['/project/also.scad', '/project/height.dat', '/project/logo.svg', '/project/part.stl', '/project/real.scad']);
    expect(collected.missing).toEqual([]);
    expect(collected.unresolved).toEqual([]);
    expect(reads.some((path) => /comment|string|notalibrary/.test(path))).toBe(false);
  });

  it('reports missing, dynamic and malformed references with their location', async () => {
    const { readFile } = disk({
      '/p/main.scad': 'use <gone.scad>\n  import(str("part", n, ".stl"));\nuse <unclosed.scad\nimport();\n',
    });
    const collected = await collectScadFiles('/p/main.scad', readFile);
    expect(collected.missing).toEqual([{ from: '/p/main.scad', line: 1, column: 6, reference: 'gone.scad' }]);
    expect(collected.unresolved).toEqual([
      { from: '/p/main.scad', line: 2, column: 10, reference: 'str("part", n, ".stl")', reason: 'dynamic' },
      { from: '/p/main.scad', line: 3, column: 6, reference: 'unclosed.scad', reason: 'malformed' },
      { from: '/p/main.scad', line: 4, column: 1, reference: '', reason: 'malformed' },
    ]);
  });

  it('keeps binary imports unchanged and resolves imports against the entry directory as fallback', async () => {
    const stl = new Uint8Array([0, 1, 2, 255]);
    const png = new Uint8Array([137, 80, 78, 71]);
    const { readFile } = disk({
      '/p/src/main.scad': 'use <../lib/logo.scad>\nlogo();\n',
      '/p/lib/logo.scad': 'module logo() { import("meshes/logo.stl"); surface(file = "texture.png"); }\n',
      '/p/lib/meshes/logo.stl': stl,
      '/p/src/texture.png': png,
    });
    const collected = await collectScadFiles('/p/src/main.scad', readFile);
    const byPath = Object.fromEntries(collected.files.map((file) => [file.path, file.content]));
    expect(byPath['/project/lib/meshes/logo.stl']).toBe(stl);
    expect(byPath['/project/src/texture.png']).toBe(png);
    expect(collected.unresolved).toEqual([]);
  });

  it('decodes SCAD files returned as bytes', async () => {
    const { readFile } = disk({
      '/p/main.scad': new TextEncoder().encode('include <ü.scad>\n'),
      '/p/ü.scad': new TextEncoder().encode('x = "ä";\n'),
    });
    const collected = await collectScadFiles('/p/main.scad', readFile);
    expect(collected.source).toBe('include <ü.scad>\n');
    expect(collected.files).toEqual([{ path: '/project/ü.scad', content: 'x = "ä";\n' }]);
  });

  it('stops at the file and byte limits and reports the reference', async () => {
    const files = {
      '/p/main.scad': 'use <a.scad>\nuse <b.scad>\nuse <c.scad>\n',
      '/p/a.scad': 'aaaa',
      '/p/b.scad': 'bbbb',
      '/p/c.scad': 'cccc',
    };
    const byCount = await collectScadFiles('/p/main.scad', disk(files).readFile, { maxFiles: 3 });
    expect(paths(byCount)).toEqual(['/project/a.scad', '/project/b.scad']);
    expect(byCount.limitExceeded).toEqual({
      limit: 'maxFiles',
      max: 3,
      reference: { from: '/p/main.scad', line: 3, column: 6, reference: 'c.scad' },
    });

    const mainBytes = files['/p/main.scad'].length;
    const bySize = await collectScadFiles('/p/main.scad', disk(files).readFile, { maxBytes: mainBytes + 4 });
    expect(paths(bySize)).toEqual(['/project/a.scad']);
    expect(bySize.limitExceeded).toMatchObject({ limit: 'maxBytes', max: mainBytes + 4, reference: { reference: 'b.scad' } });

    const unlimited = await collectScadFiles('/p/main.scad', disk(files).readFile);
    expect(unlimited.limitExceeded).toBeUndefined();
  });

  it('reports references that cannot resolve inside the virtual filesystem', async () => {
    const { readFile } = disk({
      '/p/main.scad': 'use </shared/abs.scad>\nuse <../libs/x.scad>\n',
      '/shared/abs.scad': '',
      '/libs/x.scad': '',
    });
    const collected = await collectScadFiles('/p/main.scad', readFile, { libraryPaths: ['/libs'] });
    expect(paths(collected)).toContain('/libraries/x.scad');
    expect(collected.unresolved.map((r) => [r.reference, r.reason])).toEqual([
      ['/shared/abs.scad', 'unmappable'],
      ['../libs/x.scad', 'unmappable'],
    ]);
  });

  it('maps virtual paths in diagnostics back to real files', async () => {
    const { readFile } = disk({
      '/ws/a/b/main.scad': 'use <../../lib/x.scad>\n',
      '/ws/lib/x.scad': 'include <sub/y.scad>\n',
      '/ws/lib/sub/y.scad': '',
    });
    const collected = await collectScadFiles('/ws/a/b/main.scad', readFile);
    expect(toRealPath(collected, '/project/a/b/../../lib/sub/y.scad')).toBe('/ws/lib/sub/y.scad');
    expect(toRealPath(collected, '/project/unknown.scad')).toBeUndefined();
    const mapped = mapDiagnosticPaths(
      [
        { severity: 'warning', message: 'w', file: '/project/a/b/../../lib/sub/y.scad', line: 2 },
        { severity: 'error', message: 'e', file: '/elsewhere.scad' },
        { severity: 'info', message: 'i' },
      ],
      collected,
    );
    expect(mapped).toEqual([
      { severity: 'warning', message: 'w', file: '/ws/lib/sub/y.scad', line: 2 },
      { severity: 'error', message: 'e', file: '/elsewhere.scad' },
      { severity: 'info', message: 'i' },
    ]);
  });

  it('accepts Windows paths and reads with forward slashes', async () => {
    const { readFile, reads } = disk({
      'C:/ws/src/main.scad': 'include <..\\lib\\x.scad>\n',
      'C:/ws/lib/x.scad': '',
    });
    const collected = await collectScadFiles('C:\\ws\\src\\main.scad', readFile);
    expect(reads).toEqual(['C:/ws/src/main.scad', 'C:/ws/lib/x.scad']);
    expect(collected.mainPath).toBe('/project/src/main.scad');
    expect(collected.realPaths['/project/lib/x.scad']).toBe('C:/ws/lib/x.scad');
  });

  it('rejects relative paths and a missing entry file', async () => {
    const { readFile } = disk({});
    await expect(collectScadFiles('main.scad', readFile)).rejects.toThrow(TypeError);
    await expect(collectScadFiles('/p/main.scad', readFile, { libraryPaths: ['libs'] })).rejects.toThrow(TypeError);
    await expect(collectScadFiles('/p/main.scad', readFile)).rejects.toThrow(/Entry file not found/);
  });
});
