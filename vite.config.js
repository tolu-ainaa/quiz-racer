import { defineConfig } from 'vite';

// In development the game talks to the local online server (npm run server) through this
// address, so it also works from a phone on the same Wi-Fi.
export default defineConfig({
  server: { proxy: { '/api': 'http://127.0.0.1:8787' } },
  preview: { proxy: { '/api': 'http://127.0.0.1:8787' } },
});
