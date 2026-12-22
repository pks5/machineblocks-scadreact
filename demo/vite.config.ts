import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { sourceAliases } from '../sourceAliases';

export default defineConfig({
  root: __dirname,
  plugins: [react()],
  worker: { format: 'es' },
  resolve: { alias: sourceAliases },
  build: { outDir: resolve(__dirname, 'dist'), emptyOutDir: true },
});
