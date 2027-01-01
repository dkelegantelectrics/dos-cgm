import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const ROOT_DIR = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@dos-cgm/snapshots': resolve(ROOT_DIR, 'packages/snapshots/src/index.ts'),
      '@dos-cgm/engine': resolve(ROOT_DIR, 'packages/engine/src/index.ts'),
    },
  },
  test: {
    testTimeout: 15000,
    hookTimeout: 15000,
    maxWorkers: 3,
    projects: [
      {
        extends: true,
        test: {
          name: 'in-memory',
          include: [
            'packages/snapshots/test/**/*.spec.ts',
            'packages/engine/test/**/*.spec.ts',
          ],
          pool: 'forks',
          poolOptions: {
            forks: {
              singleFork: true,
              isolate: false,
            },
          },
        },
      },
      {
        extends: true,
        test: {
          name: 'db-pglite',
          include: ['packages/db-tests/src/**/*.spec.ts'],
          pool: 'forks',
          poolOptions: {
            forks: {
              maxForks: 2,
              minForks: 1,
            },
          },
        },
      },
    ],
  },
});
