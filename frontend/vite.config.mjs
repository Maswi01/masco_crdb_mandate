import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const htmlInputs = Object.fromEntries(
  readdirSync(process.cwd())
    .filter((file) => file.endsWith('.html'))
    .map((file) => [file.replace(/\.html$/, ''), resolve(process.cwd(), file)])
);

export default defineConfig({
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      input: htmlInputs,
    },
  },
});
