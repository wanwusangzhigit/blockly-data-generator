import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const webRoot = fileURLToPath(new URL('.', import.meta.url));
const sharedSrc = fileURLToPath(new URL('../shared/src/index.ts', import.meta.url));
const outDir = fileURLToPath(new URL('../dist/web', import.meta.url));

export default defineConfig({
  root: webRoot,
  plugins: [react()],
  resolve: {
    // 直接引用 shared 源码，开发期无需先构建 shared 包。
    alias: { '@gen/shared': sharedSrc },
  },
  server: {
    // 开发时把 /api 代理到后端，前端只需一个 Vite 端口。
    proxy: {
      '/api': { target: 'http://127.0.0.1:3000', changeOrigin: true },
    },
  },
  build: {
    outDir,
    emptyOutDir: true,
    // Monaco（含全量语言）作为独立懒加载 chunk，体积较大属预期。
    chunkSizeWarningLimit: 5000,
  },
});
