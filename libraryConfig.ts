import { resolve } from 'node:path';
import { defineConfig, type PluginOption } from 'vite';

interface LibraryOptions {
  /** Package directory. */
  root: string;
  /** Entry name → path relative to the package directory. */
  entries: Record<string, string>;
  /** Bare module ids that stay imports (dependencies and peer dependencies). */
  external: string[];
  plugins?: PluginOption[];
}

/** Shared Vite library build for the workspace packages. */
export function libraryConfig({ root, entries, external, plugins = [] }: LibraryOptions) {
  const externalPattern = external.map((id) => new RegExp(`^${id.replace(/[/.]/g, '\\$&')}($|/)`));
  return defineConfig({
    root,
    esbuild: { jsx: 'automatic' },
    worker: { format: 'es' },
    plugins,
    build: {
      lib: {
        entry: Object.fromEntries(Object.entries(entries).map(([name, path]) => [name, resolve(root, path)])),
        formats: ['es'],
      },
      rollupOptions: { external: externalPattern },
      outDir: resolve(root, 'dist'),
      emptyOutDir: true,
      target: 'es2022',
      sourcemap: true,
      minify: false,
    },
  });
}
