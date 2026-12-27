import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

import { createGateway } from './server/gateway.mjs'

function attachGateway(server) {
  const gateway = createGateway({ allowDemo: true })
  server.middlewares.use(gateway.handle)
  server.httpServer?.once('close', gateway.close)
}

export default defineConfig({
  plugins: [vue(), {
    name: 'pxb-auth',
    configureServer: attachGateway,
    configurePreviewServer: attachGateway
  }],
  // 相对路径，方便把 dist/ 放到任意子目录（例如后端静态目录）下
  base: './',
  server: {
    host: '127.0.0.1',
    port: 8123,
    strictPort: false,
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.pxb-data/**', '**/server/**'] }
  },
  preview: {
    host: '127.0.0.1',
    port: 4173
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1200
  }
})
