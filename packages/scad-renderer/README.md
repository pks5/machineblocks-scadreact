# @machineblocks/scad-renderer

The engine-independent contract for rendering OpenSCAD source to a triangle mesh: the
`ScadRenderer` interface, its request and result types, errors, mesh parsers, and the OpenSCAD
command-line semantics shared by all engines that run OpenSCAD themselves.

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
`normals`, and optional RGBA `colors` per vertex in sRGB with components in 0..1, in a Z-up
coordinate system. Typed arrays allow transfer from workers without copying.

## Mesh parsers

```ts
import { parseOff, parseStl } from '@machineblocks/scad-renderer';

const model = parseOff(offText);         // keeps per-face colors
const other = parseStl(stlBytesOrText);  // binary or ASCII
```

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
