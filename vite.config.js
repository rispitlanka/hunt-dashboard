import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/admin': { target: 'http://localhost:3000', changeOrigin: true },
      '/auth': { target: 'http://localhost:3000', changeOrigin: true },
      '/perk-hunters/desk': { target: 'http://localhost:3000', changeOrigin: true },
      '/perk-hunters/prize': { target: 'http://localhost:3000', changeOrigin: true },
    },
  },
})
