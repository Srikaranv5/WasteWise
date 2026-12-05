import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // The Three.js scene (about 930 kB, 255 kB gzip) is a lazy chunk fetched only for the 3D view.
    // Every eagerly loaded chunk stays well under this limit.
    chunkSizeWarningLimit: 1_000,
  },
  test: { include: ['src/**/*.test.{ts,tsx}'] },
})
