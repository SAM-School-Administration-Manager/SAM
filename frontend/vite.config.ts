import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Allow local .test custom domains (via /etc/hosts) alongside localhost subdomains.
    allowedHosts: ['localhost', '.localhost', '.test'],
  },
})
