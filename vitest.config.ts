/**
 * Vitest config: Node environment with V8 coverage over `src/` on every run.
 *
 * Coverage is reported, not gated: cover decisions and error paths, not a
 * percentage.
 *
 * @module
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    coverage: {
      enabled: true,
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts'],
    },
  },
});
