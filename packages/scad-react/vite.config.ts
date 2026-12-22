import { libraryConfig } from '../../libraryConfig';

export default libraryConfig({
  root: import.meta.dirname,
  entries: { index: 'src/index.ts' },
  external: ['@machineblocks/scad-renderer', 'react', 'three'],
});
