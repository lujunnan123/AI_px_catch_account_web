import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [vue()],
  // 相对路径，方便把 dist/ 放到任意子目录（例如后端静态目录）下
  base: './',
  server: {
    host: '127.0.0.1',
    port: 8123,
    strictPort: false,
    // 同源代理到后端 runner（FastAPI，默认 127.0.0.1:8770）：
    // 前端页面留空「后端 API 基址」即可请求 /api/*，由 Vite 转发，避开 CORS
    proxy: {
      '/api': { target: 'http://127.0.0.1:8770', changeOrigin: true }
    }
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    proxy: {
      '/api': { target: 'http://127.0.0.1:8770', changeOrigin: true }
    }
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1200
  }
})
