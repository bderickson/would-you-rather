import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: {
    __BUILD_TIME__: JSON.stringify(Date.now()),
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
