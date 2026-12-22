import { defineConfig } from 'vitest/config';

/** The fever sweep, out of `npm test` for the reason `vitest.sweep.config.ts` gives. */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/sweep/heat.sweep.ts'],
    disableConsoleIntercept: true,
    testTimeout: 30 * 60_000,
    hookTimeout: 30 * 60_000,
  },
});
