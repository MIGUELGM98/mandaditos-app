import vue from '@vitejs/plugin-vue';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [vue()],
  server: {
    port: 4530,
    open: true,
    // En desarrollo, la API y el tiempo real los atiende server/ (npm run dev:server)
    proxy: {
      '/api': 'http://localhost:4531',
      '/socket.io': { target: 'http://localhost:4531', ws: true },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
