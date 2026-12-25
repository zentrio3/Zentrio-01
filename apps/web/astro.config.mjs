import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../../');

export default defineConfig({
  output: 'static',
  integrations: [react()],
  site: 'https://zentrio.ai',
  server: {
    host: true,
    port: 4321,
  },
  vite: {
    plugins: [tailwindcss()],
    envDir: rootDir,
    envPrefix: ['PUBLIC_', 'VITE_'],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
        '@zentrio/shared': path.resolve(rootDir, 'packages/shared/src/index.ts'),
        '@zentrio/ui': path.resolve(rootDir, 'packages/ui/src/index.ts'),
      },
    },
    server: {
      host: true,
      proxy: {
        '/api': {
          target: 'http://localhost:3000',
          changeOrigin: true,
          secure: false,
        },
        '/uploads': {
          target: 'http://localhost:3000',
          changeOrigin: true,
          secure: false,
        },
        '/admin/payments': {
          target: 'http://localhost:3000',
          changeOrigin: true,
          secure: false,
        },
        '/admin/revenue': {
          target: 'http://localhost:3000',
          changeOrigin: true,
          secure: false,
        },
        '/admin/refunds': {
          target: 'http://localhost:3000',
          changeOrigin: true,
          secure: false,
        },
        '/admin/subscriptions': {
          target: 'http://localhost:3000',
          changeOrigin: true,
          secure: false,
        },
      },
    },
  },
});
