import { defineConfig } from 'vitest/config';
import { sourceAliases } from './sourceAliases';

export default defineConfig({
  resolve: { alias: sourceAliases },
  test: {
    include: ['packages/*/test/**/*.test.ts'],
  },
});
