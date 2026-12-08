import { defineConfig } from '@playwright/test'

// The browser test needs the app running as in development:
// the server on :8000 and `npm run dev` on :5173 (started here if it isn't running yet)
export default defineConfig({
  testDir: './e2e',
  use: { baseURL: 'http://localhost:5173' },
  webServer: { command: 'npm run dev', url: 'http://localhost:5173', reuseExistingServer: true },
})
