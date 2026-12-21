import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/api/**/*.test.ts'],
    pool: 'forks',
    fileParallelism: false,
    testTimeout: 90000,
    hookTimeout: 90000
  }
});
