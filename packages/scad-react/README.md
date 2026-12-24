# @machineblocks/scad-react

React components that render OpenSCAD source code to an interactive 3D view, in browsers and VS
Code webviews. No iframe. The rendering engine is interchangeable: any implementation of the
[`ScadRenderer`](../scad-renderer) contract works.

```tsx
<ScadPreview renderer={createRenderer} source={scadSource} />
```

## Installation

```sh
npm install @machineblocks/scad-react react three
npm install @machineblocks/scad-renderer-wasm   # or another engine
```

`react` (18 or newer) and `three` (0.160 or newer) are peer dependencies. This package does not
depend on any engine.

## Usage

```tsx
import { ScadPreview } from '@machineblocks/scad-react';
import { createOpenScadWasmRenderer } from '@machineblocks/scad-renderer-wasm';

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

The components fill their parent element; give the parent a size. The engine has its own hosting
requirements; for the WebAssembly engine see
[its README](../scad-renderer-wasm#hosting-requirements).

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

- `files` keep their directory structure, so `include <../lib/utils.scad>` and
  `use <lib/utils.scad>` resolve as they do on disk.
- An unknown `presetName` is reported as an error listing the available parameter sets.
- Precedence follows OpenSCAD: a value from the selected parameter set wins over a `defines` entry
  for the same variable; `defines` override the source's own assignments.

### Dependencies and export

The webview has no file access, so the files a model uses are collected where they are, for
example in a VS Code extension host, with `collectScadFiles` from
[`@machineblocks/scad-renderer`](../scad-renderer#dependencies-and-export). Its result fits the
props directly. For download, `getModel()` on the ref returns the model currently displayed, and
`serializeStl` / `serialize3mf` turn it into bytes:

```tsx
import { useRef } from 'react';
import { ScadPreview, serialize3mf, type ModelViewerHandle } from '@machineblocks/scad-react';

// Extension host: const collected = await collectScadFiles(entryPath, readFile); → post to webview
function Preview({ collected }: { collected: CollectedScad }) {
  const preview = useRef<ModelViewerHandle>(null);
  const download = () => {
    const model = preview.current?.getModel();
    if (model) saveBytes('model.3mf', serialize3mf(model, { title: 'Model' })); // host-provided
  };
  return (
    <>
      <ScadPreview ref={preview} renderer={createRenderer}
        mainPath={collected.mainPath} source={collected.source} files={collected.files} />
      <button onClick={download}>Download 3MF</button>
    </>
  );
}
```

`getModel()` returns the model of the last successful render. It stays the same when a later
render fails and becomes `null` when the source is cleared. Do not modify the returned model or
transfer its buffers, because the view still uses them. `collectScadFiles` is not re-exported:
it needs file access, which a webview does not have.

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
The ref exposes `ModelViewerHandle` (`resetCamera()`, `getModel()`).

### `ModelViewer`

Displays a `MeshModel` with orbit controls (Z up). Independent of OpenSCAD and of any engine.

| Prop | Description |
|---|---|
| `model` | `MeshModel \| null` |
| `color` | Surface color for meshes without vertex colors. Default `#f9d72c`. |
| `background` | CSS color; transparent when omitted. |
| `preserveCamera` | Keep the camera when the model changes. Default `true`; the first model is always framed. |

The ref handle provides `resetCamera()` and `getModel()` (the model currently displayed).
`parseOff` and `parseStl` (re-exported from `@machineblocks/scad-renderer`) turn OFF and STL
files into a `MeshModel`; `serializeStl` and `serialize3mf` (also re-exported) write a
`MeshModel` as STL or 3MF bytes.

The contract types (`RenderRequest`, `RenderResult`, `MeshModel`, `ScadRenderer`, …) and
`ScadRenderError` / `isAbortError` are re-exported for convenience.

## Hosting

- No global CSS, no element IDs; any number of instances can coexist.
- The components need no CSP entries of their own; the engine's requirements apply.
- Each `ModelViewer` owns one WebGL context; browsers limit concurrent contexts (typically 16).

## License

MIT
