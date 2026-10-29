import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Load .env exactly the way the server does (non-empty values override the
    // shell) so live suites use the same credentials as the running app.
    setupFiles: ['./vitest.setup.ts'],
  },
});
