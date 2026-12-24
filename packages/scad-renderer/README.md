# @machineblocks/scad-renderer

The engine-independent contract for rendering OpenSCAD source to a triangle mesh: the
`ScadRenderer` interface, its request and result types, errors, mesh parsers and STL/3MF
serializers, SCAD dependency collection, and the OpenSCAD command-line semantics shared by all
engines that run OpenSCAD themselves.

No runtime dependencies. Runs in browsers, workers and Node.js.

| Package | Role |
|---|---|
| `@machineblocks/scad-renderer` | This contract |
| [`@machineblocks/scad-renderer-wasm`](../scad-renderer-wasm) | Engine running the OpenSCAD WebAssembly build in a Web Worker |
| [`@machineblocks/scad-react`](../scad-react) | React components that work with any engine |

## The contract

```ts
interface ScadRenderer {
  render(request: RenderRequest, options?: { signal?: AbortSignal }): Promise<RenderResult>;
  dispose(): void;
}
```

- `RenderRequest`: `source`, `mainPath` (default `/main.scad`), `files` (`{ path, content }`
  with text or binary content), `presetFile` and `presetName` (OpenSCAD Customizer parameter
  sets), `defines` (`-D` overrides), `preview` (`$preview`).
- `RenderResult`: `model` (`MeshModel`), `diagnostics` (warnings and infos), `log` (console
  output), `elapsedMs`.
- Failures reject with `ScadRenderError` (`diagnostics` with severity, message, file and line;
  `log`). Cancellation rejects with an `AbortError`; test it with `isAbortError(error)`.

Engine rules:

- Never block the caller's thread for the duration of a render.
- Process the requests of one instance one at a time, in call order.
- Stop running work on abort and on `dispose`, and release all workers, processes and memory.
- Report an unknown `presetName` as an error; OpenSCAD itself silently ignores it.
- A parameter-set value wins over a `defines` entry for the same variable, as in OpenSCAD.

`MeshModel` holds `positions` (non-indexed triangles unless `indices` is given), optional
`normals`, and optional RGBA `colors` per vertex in sRGB with components in 0..1, in a
right-handed, Z-up coordinate system in millimetres. Typed arrays allow transfer from workers
without copying.

## Mesh parsers

```ts
import { parseOff, parseStl } from '@machineblocks/scad-renderer';

const model = parseOff(offText);         // keeps per-face colors
const other = parseStl(stlBytesOrText);  // binary or ASCII
```

## Dependencies and export

Engines never read files themselves: every file a model uses must be in `RenderRequest.files`.
`collectScadFiles` gathers them where the files are (for example a VS Code extension host);
`serializeStl` and `serialize3mf` write the rendered `MeshModel` wherever it is displayed. All
three are pure functions without DOM or Node.js APIs.

```ts
import { readFile } from 'node:fs/promises';
import { collectScadFiles, mapDiagnosticPaths, serialize3mf, ScadRenderError } from '@machineblocks/scad-renderer';

// 1. Read the entry file and everything it uses. The caller supplies file access.
const collected = await collectScadFiles('/ws/models/brick.scad', async (path) => {
  try {
    return await readFile(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}, { libraryPaths: ['/home/me/.local/share/OpenSCAD/libraries'] });
for (const r of [...collected.missing, ...collected.unresolved]) {
  console.warn(`${r.from}:${r.line}:${r.column}: cannot follow ${r.reference}`);
}

// 2. Render: the result fits into a RenderRequest as it is.
try {
  const { model } = await renderer.render({
    mainPath: collected.mainPath,
    source: collected.source,
    files: collected.files,
  });
  // 3. Export.
  const bytes = serialize3mf(model, { title: 'Brick' }); // or serializeStl(model)
} catch (error) {
  // OpenSCAD reports virtual paths; map them back to real files.
  if (error instanceof ScadRenderError) console.error(mapDiagnosticPaths(error.diagnostics, collected));
}
```

### `collectScadFiles(entryPath, readFile, options?)`

- `readFile(path)` returns `string | Uint8Array`, or `undefined` if the file does not exist. It
  is called at most once per path, with absolute paths using `/` (Windows: `C:/…`).
- Follows `use <…>`, `include <…>`, and `import(…)` / `surface(…)` with a string-literal file
  argument. Comments and strings are skipped. Imported files (STL, 3MF, SVG, DXF, DAT, PNG…) keep
  their content as read; SCAD files become text.
- Search order as in OpenSCAD: the including file's directory first, then `libraryPaths`
  (`OPENSCADPATH`) for `use`/`include`, or the entry file's directory for `import`/`surface`.
  Every file is read once; cycles terminate; unused files are never read.
- Layout: project files keep their relative arrangement below `/project` (their deepest common
  directory becomes `/project`), so `use <../../node_modules/…>` still resolves. Files from
  `libraryPaths` go below `/libraries`, which the official OpenSCAD WebAssembly build searches by
  itself. Every followed reference is checked against the virtual layout.
- Reports instead of failing: `missing` (not found), `unresolved` with `reason` `'dynamic'`
  (non-literal argument), `'malformed'` or `'unmappable'` (cannot resolve in the virtual
  filesystem, for example an absolute path), and `limitExceeded` (`maxFiles`, default 1000;
  `maxBytes`, default 64 MiB).
- `realPaths` maps every virtual path back to its real path. `toRealPath(collected, path)` and
  `mapDiagnosticPaths(diagnostics, collected)` use it and also accept paths such as
  `/project/a/../lib/x.scad`, which OpenSCAD reports for files reached through `..`.

### `serializeStl(model, options?)` and `serialize3mf(model, options?)`

Both return a `Uint8Array` and work with and without `indices`. Coordinates are written unchanged,
in millimetres.

- STL: binary by default, `{ format: 'ascii' }` optional. Facet normals come from the triangle
  winding; zero-area triangles are skipped. No colors.
- 3MF: an OPC package with `[Content_Types].xml`, `_rels/.rels` and `3D/3dmodel.model`,
  `unit="millimeter"`, optional `objectName`, `title` and other core `metadata`. Vertices are
  deduplicated by position so closed meshes stay closed. Vertex colors become one
  `basematerials` color per triangle: the color shared by at least two corners, otherwise the
  first corner's color (colors are never mixed). Models without colors get no materials.
  The ZIP is uncompressed (Stored), which keeps this package free of dependencies.

## OpenSCAD command line (`/cli`)

For engines that run OpenSCAD themselves, for example a native process:

```ts
import { buildInvocation, toRenderResult } from '@machineblocks/scad-renderer/cli';

const invocation = buildInvocation(request, { backend: 'manifold', extraArgs: [] });
// write invocation.files, run `openscad ...invocation.args`, read invocation.outputPath
const model = parseOff(outputText);
const result = toRenderResult({ exitCode, log, model, elapsedMs }); // throws ScadRenderError
```

`buildInvocation` validates the request (preset file, parameter set, variable names, paths) and
returns the files to write and the arguments. `toRenderResult` turns console output into
diagnostics and decides whether the run succeeded. Using both keeps the results of all
OpenSCAD engines identical.

All paths in `files`, `args` and `outputPath` are absolute paths of a virtual filesystem rooted at
`/`. An engine using a real filesystem must map them below its own root directory.

## License

MIT
