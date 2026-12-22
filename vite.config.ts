/** The browser talks to the local API through a same-origin development proxy. */
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { apiPort } from './src/config/ports.js';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    allowedHosts: ['.e2b.app'],
    proxy: { '/api': `http://127.0.0.1:${apiPort(process.env.HIZAKI_API_PORT)}` },
  },
  build: { outDir: 'dist/client' },
});
