import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Resolve the workspace root (one level above client/) so importing the shared
// contract from ../shared works both for module resolution and the dev server FS.
const workspaceRoot = fileURLToPath(new URL('..', import.meta.url));
const sharedDir = fileURLToPath(new URL('../shared', import.meta.url));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@shared': sharedDir,
    },
  },
  server: {
    proxy: {
      '/api': 'http://localhost:3001',
    },
    fs: {
      // Allow importing files (../shared/types) from outside client/.
      allow: [workspaceRoot],
    },
  },
});
