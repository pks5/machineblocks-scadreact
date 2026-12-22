# @machineblocks/scad-react

React components that render OpenSCAD source code to an interactive 3D view, directly in the
browser or in a VS Code webview. No server, no iframe.

```tsx
<ScadPreview renderer={createRenderer} source={scadSource} />
```

The package consists of three independent parts:

| Part | Entry point | Knows about |
|---|---|---|
| `ScadRenderer` interface, types, `ScadRenderError` | `@machineblocks/scad-react` | nothing engine-specific |
| `ModelViewer` (three.js), `parseOff`, `parseStl` | `@machineblocks/scad-react` | triangle meshes only |
| `ScadPreview` | `@machineblocks/scad-react` | a `ScadRenderer` and a `ModelViewer` |
| `createOpenScadWasmRenderer` | `@machineblocks/scad-react/openscad` | the OpenSCAD WebAssembly build |

The model of this library (BlockML, under `blocks/`) is the authoritative specification; this
README summarizes it.

## Installation

```sh
npm install @machineblocks/scad-react react three
```

`react` (18 or newer) and `three` (0.160 or newer) are peer dependencies.

The OpenSCAD runtime (`openscad.js` and `openscad.wasm`) is **not** part of this package. Download
the official WebAssembly build (reference: `OpenSCAD-2025.03.25.wasm24456-WebAssembly-web.zip`
from <https://files.openscad.org/playground/>) and serve both files from your application. See
[Licensing](#licensing) for the obligations this entails.

## Usage

```tsx
import { ScadPreview } from '@machineblocks/scad-react';
import { createOpenScadWasmRenderer } from '@machineblocks/scad-react/openscad';

const createRenderer = () =>
  createOpenScadWasmRenderer({
    scriptUrl: '/openscad-runtime/openscad.js',
    wasmUrl: '/openscad-runtime/openscad.wasm',
  });

export function Preview({ source }: { source: string }) {
  return (
    <div style={{ height: 400 }}>
      <ScadPreview
        renderer={createRenderer}
        source={source}
        onError={(error) => console.warn(error.diagnostics)}
      />
    </div>
  );
}
```

The components fill their parent element; give the parent a size.

### Presets, defines and additional files

```tsx
<ScadPreview
  renderer={createRenderer}
  source={source}
  mainPath="/models/brick.scad"
  files={[{ path: '/lib/utils.scad', content: utilsSource }]}
  presetFile={presetJson}          // OpenSCAD Customizer JSON, text or parsed
  presetName="Brick2x4"
  defines={{ wall: 1.2, label: 'A' }}
/>
```

- `files` are written into the virtual filesystem with their directory structure preserved, so
  `include <../lib/utils.scad>` and `use <lib/utils.scad>` resolve as they do on disk.
- `presetFile` and `presetName` are passed to OpenSCAD as `-p` / `-P`. An unknown `presetName`
  is reported as an error listing the available parameter sets.
- Precedence follows OpenSCAD: a value from the selected parameter set wins over a `defines` entry
  for the same variable; `defines` override the source's own assignments.

## API

### `ScadPreview`

Accepts all fields of `RenderRequest` as props, plus:

| Prop | Description |
|---|---|
| `renderer` | A `ScadRenderer` instance (owned by the caller) or a factory (called once per mounted component; its renderer is disposed on unmount). |
| `debounceMs` | Delay between the last input change and the start of a render. Default `300`. The first render starts immediately. |
| `viewerProps` | Props forwarded to `ModelViewer` (`color`, `background`, `preserveCamera`). |
| `className`, `style`, `children` | Applied to the container; `children` render on top of the view. |
| `onRenderStart(request)` | A render started. |
| `onRenderComplete(result)` | A render succeeded and its model is now displayed. |
| `onError(error: ScadRenderError)` | The render of the newest inputs failed. The last model stays visible. |
| `onStatusChange(status)` | `'idle' \| 'rendering' \| 'success' \| 'error'` |

Inputs are compared by value, so passing new but equal objects does not re-render. At most one
render runs per preview; inputs that change meanwhile are coalesced and only the newest is rendered
next. Results are displayed in request order, so an outdated result never replaces a newer one.
The ref exposes `ModelViewerHandle`.

### `ModelViewer`

Displays a `MeshModel` with orbit controls (Z up). Independent of OpenSCAD.

| Prop | Description |
|---|---|
| `model` | `MeshModel \| null` |
| `color` | Surface color for meshes without vertex colors. Default `#f9d72c`. |
| `background` | CSS color; transparent when omitted. |
| `preserveCamera` | Keep the camera when the model changes. Default `true`; the first model is always framed. |

The ref handle provides `resetCamera()`.

`MeshModel` holds `positions` (non-indexed triangles unless `indices` is given), optional
`normals`, and optional RGBA `colors` per vertex in sRGB with components in 0..1. `parseOff(text)`
and `parseStl(data)` convert OFF and STL (ASCII or binary) into a `MeshModel`.

### `ScadRenderer`

```ts
interface ScadRenderer {
  render(request: RenderRequest, options?: { signal?: AbortSignal }): Promise<RenderResult>;
  dispose(): void;
}
```

`render` resolves with `{ model, diagnostics, log, elapsedMs }`, rejects with a `ScadRenderError`
(`diagnostics` with severity, message, file and line where known; the full `log`) or with an
`AbortError` (`isAbortError(error)`). Any engine implementing this interface can be passed to
`ScadPreview`.

### `createOpenScadWasmRenderer(options)`

| Option | Description |
|---|---|
| `scriptUrl`, `wasmUrl` | URLs of the unmodified `openscad.js` and `openscad.wasm`. Required. |
| `baseFiles` | Files present in every render, e.g. fonts with a `fonts.conf`, shared libraries. |
| `backend` | OpenSCAD geometry backend. Default `manifold`. |
| `extraArgs` | Additional command-line arguments for every invocation. |

Each renderer owns one Web Worker, created on the first render. Every render runs a fresh
OpenSCAD instance (the compiled WebAssembly module is cached per URL, so this takes milliseconds).
Aborting a running render terminates the worker; the next render starts a new one.

## Hosting requirements

### Resource loading

The library resolves no resource by itself; the only external resources are the two runtime files.

- **Browser application:** any URL reachable by `fetch`.
- **VS Code webview:** URIs from `webview.asWebviewUri(...)`; add the runtime folder to
  `localResourceRoots`.

Both files are fetched on the main thread. The worker performs no network access: it receives the
loader as text and the compiled `WebAssembly.Module`. The library's worker code is embedded in its
JavaScript bundle and started from a `blob:` URL, so bundlers need no worker or asset configuration.

### Content Security Policy

| Directive | Required value | Reason |
|---|---|---|
| `script-src` | `'wasm-unsafe-eval'` | Compile `openscad.wasm` |
| `script-src`, `worker-src` | `blob:` | Start the worker and load the OpenSCAD loader inside it |
| `connect-src` | origin of `scriptUrl` and `wasmUrl` | Fetch the runtime files |

Example for a VS Code webview:

```
default-src 'none'; img-src ${webview.cspSource}; style-src ${webview.cspSource};
script-src ${webview.cspSource} 'wasm-unsafe-eval' blob:; worker-src blob:;
connect-src ${webview.cspSource};
```

The library injects no global CSS and uses no element IDs; any number of instances can coexist.

### Files and fonts

The host supplies every file a model reads (`files` per render, `baseFiles` per renderer). `text()`
needs fonts: provide font files plus a `fonts.conf` through `baseFiles`.

### Limitations

- Only 3D results are displayed; a 2D top-level object is reported as an error.
- No render progress; a running render can only be cancelled as a whole.
- Each `ModelViewer` owns one WebGL context; browsers limit concurrent contexts (typically 16).
- Renders of one renderer instance run sequentially. Share one instance to limit memory, or use
  one per preview for parallelism.
- The OpenSCAD WebAssembly build is single-threaded; complex CGAL renders can take long.

## Licensing

This package is MIT licensed and contains only code written for it. The OpenSCAD Playground was
used as a functional reference only; no Playground code was copied or adapted.

The OpenSCAD WebAssembly build is **not** included. It is licensed under the GPL (because of CGAL,
effectively GPL-3.0 as a combined work) and contains further components under LGPL, Apache-2.0,
MPL-2.0, BSL-1.0 and other licenses. The library communicates with it only through files, command-line
arguments and console output, and never modifies it.

Whoever serves or ships `openscad.js` / `openscad.wasm` (a website, a VS Code extension) must meet
the GPL obligations for that distribution: provide the license texts and notices, and make the
corresponding source available. This is an engineering assessment, not legal advice.

## Development

```sh
npm install
npm run fetch-openscad   # downloads the runtime into demo/public/openscad-runtime
npm run dev              # demo with all examples
npm test                 # unit tests; integration tests run the real WASM if fetched
npm run build            # library into dist/
npx blockml validate     # validates the model
```
