import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: here('.'),
  plugins: [react(), tailwindcss()],
  resolve: { alias: [{ find: /^xlsx$/, replacement: here('./xlsx-stub.js') }, { find: /^(\.\.?\/)+firebase$/, replacement: here('./firebase-stub.ts') }] },
  server: { host: '127.0.0.1', port: 4173, strictPort: true, fs: { allow: [here('..')] } },
});
