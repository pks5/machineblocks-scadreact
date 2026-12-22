# @machineblocks/scad-renderer-wasm

A [`ScadRenderer`](../scad-renderer) that runs the official OpenSCAD WebAssembly build in a Web
Worker, in browsers and VS Code webviews. No server needed.

```sh
npm install @machineblocks/scad-renderer-wasm
```

The OpenSCAD runtime (`openscad.js` and `openscad.wasm`) is **not** part of this package.
Download the official WebAssembly build (reference:
`OpenSCAD-2025.03.25.wasm24456-WebAssembly-web.zip` from
<https://files.openscad.org/playground/>) and serve both files from your application. See
[Licensing](#licensing) for the obligations this entails.

## Usage

```ts
import { createOpenScadWasmRenderer } from '@machineblocks/scad-renderer-wasm';

const renderer = createOpenScadWasmRenderer({
  scriptUrl: '/openscad-runtime/openscad.js',
  wasmUrl: '/openscad-runtime/openscad.wasm',
});

const { model, diagnostics } = await renderer.render({ source: 'cube(10);' });
renderer.dispose();
```

With React, pass the factory to `ScadPreview` from
[`@machineblocks/scad-react`](../scad-react):

```tsx
<ScadPreview renderer={() => createOpenScadWasmRenderer({ scriptUrl, wasmUrl })} source={source} />
```

### Options

| Option | Description |
|---|---|
| `scriptUrl`, `wasmUrl` | URLs of the unmodified `openscad.js` and `openscad.wasm`. Required. |
| `baseFiles` | Files present in every render, e.g. fonts with a `fonts.conf`, shared libraries. |
| `backend` | OpenSCAD geometry backend. Default `manifold`. |
| `extraArgs` | Additional command-line arguments for every invocation. |

Each renderer owns one Web Worker, created on the first render. Every render runs a fresh
OpenSCAD instance; the compiled WebAssembly module is cached per URL, so this takes milliseconds.
Aborting a running render terminates the worker, and the next render starts a new one.

## Hosting requirements

### Resource loading

The engine resolves no resource by itself; the only external resources are the two runtime files.

- **Browser application:** any URL reachable by `fetch`.
- **VS Code webview:** URIs from `webview.asWebviewUri(...)`; add the runtime folder to
  `localResourceRoots`.

Both files are fetched on the main thread. The worker performs no network access: it receives the
loader as text and the compiled `WebAssembly.Module`. The engine's worker code is embedded in its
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

### Files and fonts

The host supplies every file a model reads (`files` per render, `baseFiles` per renderer). `text()`
needs fonts: provide font files plus a `fonts.conf` through `baseFiles`.

### Limitations

- Only 3D results are displayed; a 2D top-level object is reported as an error.
- No render progress; a running render can only be cancelled as a whole.
- Renders of one renderer instance run sequentially. Share one instance to limit memory, or use
  one per preview for parallelism.
- The WebAssembly build is single-threaded; complex CGAL renders can take long.

## Licensing

This package is MIT licensed and contains only code written for it. The OpenSCAD Playground was
used as a functional reference only; no Playground code was copied or adapted.

The OpenSCAD WebAssembly build is **not** included. It is licensed under the GPL (because of CGAL,
effectively GPL-3.0 as a combined work) and contains further components under LGPL, Apache-2.0,
MPL-2.0, BSL-1.0 and other licenses. The engine communicates with it only through files,
command-line arguments and console output, and never modifies it.

Whoever serves or ships `openscad.js` / `openscad.wasm` (a website, a VS Code extension) must meet
the GPL obligations for that distribution: provide the license texts and notices, and make the
corresponding source available. This is an engineering assessment, not legal advice.

## License

MIT
