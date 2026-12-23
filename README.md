# SCAD React

Render OpenSCAD source code to an interactive 3D view in React applications and VS Code webviews,
without a server or iframes. The rendering engine is interchangeable.

| Package | Role |
|---|---|
| [`@machineblocks/scad-renderer`](packages/scad-renderer) | Engine contract (`ScadRenderer`), types, mesh parsers, shared OpenSCAD command-line semantics. No dependencies. |
| [`@machineblocks/scad-react`](packages/scad-react) | `ModelViewer` and `ScadPreview`. Works with any engine. |
| [`@machineblocks/scad-renderer-wasm`](packages/scad-renderer-wasm) | Engine running the official OpenSCAD WebAssembly build in a Web Worker. |

`scad-react` and `scad-renderer-wasm` depend only on `scad-renderer`, never on each other. Other
engines, such as a native OpenSCAD process for a VS Code extension host or a remote rendering
service, can be added as further packages implementing the same contract.

```tsx
import { ScadPreview } from '@machineblocks/scad-react';
import { createOpenScadWasmRenderer } from '@machineblocks/scad-renderer-wasm';

const createRenderer = () => createOpenScadWasmRenderer({ scriptUrl, wasmUrl });

<ScadPreview renderer={createRenderer} source={scadSource} />;
```

The OpenSCAD runtime itself is GPL-licensed and not part of any package; see the
[licensing notes](packages/scad-renderer-wasm#licensing). All packages are MIT licensed.

## Model

The BlockML model is the authoritative specification. Each package ships its library under
`blocks/`; the workspace catalog is `com.machineblocks.scad.workspace` in `blocks/`.

## Development

```sh
npm install
npm run fetch-openscad   # downloads the runtime into demo/public/openscad-runtime
npm run dev              # demo with all examples, using the package sources
npm test                 # unit tests; integration tests run the real WASM if fetched
npm run typecheck
npm run validate         # validates the BlockML model
npm run build            # builds all packages into packages/*/dist
npm run pack             # creates the package tarballs
npm run vbump:patch      # bump all package and library versions (also :minor, :major)
npm run deps:set -- core      # list or set @blockml/core across the workspace
npm run deps:set -- toolchain # list or set @blockml/cli (and other @blockml/* toolchain deps)
npm run publish:packages # publishes all packages to npm in dependency order
```
