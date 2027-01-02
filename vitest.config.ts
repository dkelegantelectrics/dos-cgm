import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import type { Reporter } from 'vitest/reporters';

const ROOT_DIR = fileURLToPath(new URL('.', import.meta.url));
const SQL_SUITE_MAX_MS = 15_000;

function createSqlWallClockBudgetReporter(): Reporter {
  let sqlStartedAtMs: number | null = null;
  let sqlEndedAtMs: number | null = null;
  let sawSqlTests = false;

  const isSqlModulePath = (moduleId: string): boolean =>
    moduleId.replace(/\\/g, '/').includes('packages/db-tests/');

  return {
    onTestModuleQueued(testModule) {
      if (isSqlModulePath(testModule.moduleId)) {
        sawSqlTests = true;
        const now = Date.now();
        if (sqlStartedAtMs === null || now < sqlStartedAtMs) {
          sqlStartedAtMs = now;
        }
      }
    },
    onTestModuleStart(testModule) {
      if (isSqlModulePath(testModule.moduleId)) {
        sawSqlTests = true;
        const now = Date.now();
        if (sqlStartedAtMs === null || now < sqlStartedAtMs) {
          sqlStartedAtMs = now;
        }
      }
    },
    onTestModuleEnd(testModule) {
      if (isSqlModulePath(testModule.moduleId)) {
        sqlEndedAtMs = Date.now();
      }
    },
    onTestRunEnd() {
      if (!sawSqlTests || sqlStartedAtMs === null) {
        return;
      }
      const endMs = sqlEndedAtMs ?? Date.now();
      const elapsedMs = endMs - sqlStartedAtMs;
      if (elapsedMs >= SQL_SUITE_MAX_MS) {
        console.error(
          `[SQL-TIMING-GATE FAIL] db-pglite suite took ${String(elapsedMs)}ms (budget < ${String(SQL_SUITE_MAX_MS)}ms)`,
        );
        process.exitCode = 1;
      } else {
        console.log(
          `SQL-Timing-Gate = ${String(elapsedMs)}ms < ${String(SQL_SUITE_MAX_MS)}ms`,
        );
      }
    },
  };
}

export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^@dos-cgm\/engine\/claims$/,
        replacement: resolve(ROOT_DIR, 'packages/engine/src/claims.ts'),
      },
      {
        find: /^@dos-cgm\/engine$/,
        replacement: resolve(ROOT_DIR, 'packages/engine/src/index.ts'),
      },
      {
        find: /^@dos-cgm\/snapshots$/,
        replacement: resolve(ROOT_DIR, 'packages/snapshots/src/index.ts'),
      },
    ],
  },
  test: {
    testTimeout: 15000,
    hookTimeout: 15000,
    maxWorkers: 5,
    reporters: ['default', createSqlWallClockBudgetReporter()],
    projects: [
      {
        extends: true,
        test: {
          name: 'in-memory',
          include: [
            'packages/snapshots/test/**/*.spec.{ts,tsx}',
            'packages/engine/test/**/*.spec.{ts,tsx}',
            'apps/*/test/**/*.spec.{ts,tsx}',
            'apps/*/src/**/*.spec.{ts,tsx}',
          ],
          pool: 'threads',
          poolOptions: {
            threads: {
              singleThread: true,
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
              maxForks: 4,
              minForks: 1,
            },
          },
        },
      },
    ],
  },
});
