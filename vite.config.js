import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Der Dev-Server leitet API und Uploads an den lokalen Server weiter.
// MASSARCHIV_PORT trennt Entwicklungs- von den echten Daten.
const target = `http://localhost:${process.env.MASSARCHIV_PORT || 4215}`;

export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target, changeOrigin: true, secure: false },
      '/uploads': { target, changeOrigin: true, secure: false },
    },
  },
});
