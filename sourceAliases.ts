import { resolve } from 'node:path';
import type { Alias } from 'vite';

const source = (path: string) => resolve(import.meta.dirname, 'packages', path);

/** Resolves the workspace packages to their sources (tests and demo; package builds use dist). */
export const sourceAliases: Alias[] = [
  { find: /^@machineblocks\/scad-renderer$/, replacement: source('scad-renderer/src/index.ts') },
  { find: /^@machineblocks\/scad-renderer\/cli$/, replacement: source('scad-renderer/src/cli/index.ts') },
  { find: /^@machineblocks\/scad-renderer-wasm$/, replacement: source('scad-renderer-wasm/src/index.ts') },
  { find: /^@machineblocks\/scad-react$/, replacement: source('scad-react/src/index.ts') },
];
