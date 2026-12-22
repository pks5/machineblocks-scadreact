import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  plugins: [
    {
      // The worker is inlined into dist/openscad.js; its separately emitted source map is orphaned.
      name: 'drop-inline-worker-source-maps',
      generateBundle(_options, bundle) {
        for (const fileName of Object.keys(bundle)) {
          if (/^assets\/worker-.*\.map$/.test(fileName)) delete bundle[fileName];
        }
      },
    },
  ],
  worker: { format: 'es' },
  build: {
    lib: {
      entry: {
        index: resolve(__dirname, 'src/index.ts'),
        openscad: resolve(__dirname, 'src/openscad/index.ts'),
      },
      formats: ['es'],
    },
    rollupOptions: {
      external: [/^react($|\/)/, /^three($|\/)/],
    },
    target: 'es2022',
    sourcemap: true,
    minify: false,
  },
  test: {
    include: ['test/**/*.test.ts'],
  },
});
