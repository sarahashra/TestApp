import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [react(), {
    name: 'nisa-admin-entry',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (/^\/admin(?:\/|\?|$)/.test(req.url || '')) req.url = '/admin.html';
        next();
      });
    },
  }],
  build: {
    rollupOptions: {
      input: {
        storefront: resolve(process.cwd(), 'index.html'),
        admin: resolve(process.cwd(), 'admin.html'),
      },
    },
  },
  server: {
    proxy: {
      '/api': `http://127.0.0.1:${process.env.NISA_API_PORT || process.env.PORT || 8081}`,
    },
  },
});
