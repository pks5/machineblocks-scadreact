import { createOpenScadWasmRenderer } from '@machineblocks/scad-react/openscad';

const runtimeBase = `${import.meta.env.BASE_URL}openscad-runtime/`;

/** Factory passed to `ScadPreview`; every preview gets its own renderer and worker. */
export const createRenderer = () =>
  createOpenScadWasmRenderer({
    scriptUrl: `${runtimeBase}openscad.js`,
    wasmUrl: `${runtimeBase}openscad.wasm`,
  });
