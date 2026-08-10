import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 4173,
    allowedHosts: ['.local', 'localhost', '127.0.0.1'],
    proxy: {
      '/dashboard-api': {
        target: process.env.DASHBOARD_GATEWAY_TARGET ?? 'http://home.local',
        changeOrigin: true,
      },
    },
  },
})
