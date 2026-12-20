import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/air-strings/',
  test: {
    include: ['src/**/*.test.ts'],
    passWithNoTests: true,
  },
});
