import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  server: {
    // Keep local API calls same-origin so the browser can skip CORS preflights.
    proxy: {
      '^/(?:ops/|public/)?api/v1/': 'http://localhost:8080',
      '^/actuator/health$': 'http://localhost:8080',
    },
  },
  plugins: [
    react(),
    tailwindcss(),
  ],
})
