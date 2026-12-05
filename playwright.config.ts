import { defineConfig, devices } from '@playwright/test'

const port = Number(process.env.WASTEWISE_E2E_PORT ?? 4173)
const baseURL = `http://127.0.0.1:${port}`
const preview = `npm run preview -- --host 127.0.0.1 --port ${port} --strictPort`

export default defineConfig({
  testDir: './tests/e2e',
  // Software WebGL tests share the rasterizer across browser processes.
  workers: 1,
  use: { baseURL, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: process.env.WASTEWISE_E2E_PREBUILT === '1' ? preview : `npm run build && ${preview}`,
    url: baseURL,
    timeout: 120_000,
  },
})
