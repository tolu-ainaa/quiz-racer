import { defineConfig } from 'vite';

// In development the game talks to the local online server (npm run server) through this
// address, so it also works from a phone on the same Wi-Fi.
const proxy = { '/api': { target: 'http://127.0.0.1:8787', ws: true } };

export default defineConfig({
  server: { proxy },
  preview: { proxy },
});
