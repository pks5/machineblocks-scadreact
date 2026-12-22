import { libraryConfig } from '../../libraryConfig';

export default libraryConfig({
  root: import.meta.dirname,
  entries: { index: 'src/index.ts' },
  // Applies to the main bundle only; the inlined worker bundles the contract package itself.
  external: ['@machineblocks/scad-renderer'],
  plugins: [
    {
      // The worker is inlined into dist/index.js; its separately emitted source map is orphaned.
      name: 'drop-inline-worker-source-maps',
      generateBundle(_options, bundle) {
        for (const fileName of Object.keys(bundle)) {
          if (/^assets\/worker-.*\.map$/.test(fileName)) delete bundle[fileName];
        }
      },
    },
  ],
});
