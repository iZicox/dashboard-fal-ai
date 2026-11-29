import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

/**
 * El frontend también lee el .env de la raíz del proyecto (un directorio arriba).
 * Solo se exponen al navegador las variables con prefijo VITE_; FAL_KEY nunca sale del backend.
 */
const ROOT_DIR = path.resolve(import.meta.dirname, '..');

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ROOT_DIR, '');
  const backendHost = env.BACKEND_HOST || '127.0.0.1';
  const backendPort = env.BACKEND_PORT || '4000';

  return {
    envDir: ROOT_DIR,
    plugins: [react()],
    server: {
      port: Number(env.FRONTEND_PORT || 5173),
      strictPort: true,
      proxy: {
        '/api': { target: `http://${backendHost}:${backendPort}`, changeOrigin: true },
      },
    },
    build: {
      // App local: el bundle base (React 19 + React Router + TanStack Query) ronda 540 kB sin comprimir
      chunkSizeWarningLimit: 700,
    },
    preview: {
      port: Number(env.FRONTEND_PORT || 5173),
      proxy: {
        '/api': { target: `http://${backendHost}:${backendPort}`, changeOrigin: true },
      },
    },
  };
});
