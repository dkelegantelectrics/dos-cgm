import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/db-tests/src/**/*.spec.ts'],
    pool: 'forks',
    poolOptions: {
      forks: {
        maxForks: 2,
        minForks: 1,
      },
    },
    testTimeout: 15000,
    hookTimeout: 15000,
  },
});
