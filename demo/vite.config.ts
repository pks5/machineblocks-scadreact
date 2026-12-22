import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: __dirname,
  plugins: [react()],
  worker: { format: 'es' },
  resolve: {
    alias: [
      { find: /^@machineblocks\/scad-react\/openscad$/, replacement: resolve(__dirname, '../src/openscad/index.ts') },
      { find: /^@machineblocks\/scad-react$/, replacement: resolve(__dirname, '../src/index.ts') },
    ],
  },
  build: { outDir: resolve(__dirname, 'dist'), emptyOutDir: true },
});
