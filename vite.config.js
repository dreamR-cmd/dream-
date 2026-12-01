import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'
import { adminApi } from './vite-plugin-admin.js'

export default defineConfig({
  plugins: [vue(), adminApi()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  server: {
    port: 5173,
    open: true
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return
          if (id.includes('highlight.js') || id.includes('markdown-it')) return 'markdown'
          if (id.includes('vue')) return 'vue'
          return 'vendor'
        }
      }
    }
  }
})
