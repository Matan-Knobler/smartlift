import { defineConfig } from '@playwright/test'

// The browser test needs the app running as in development:
// the server on :8000 and `npm run dev` on :5173 (started here if it isn't running yet)
export default defineConfig({
  testDir: './e2e',
  use: {
    baseURL: 'http://localhost:5173',
    // A browser that was logged in before. Many tests log in through the server alone, and a first-time
    // visitor is sent to the landing page without asking it
    storageState: {
      cookies: [],
      origins: [{ origin: 'http://localhost:5173', localStorage: [{ name: 'loggedInBefore', value: '1' }] }],
    },
  },
  webServer: { command: 'npm run dev', url: 'http://localhost:5173', reuseExistingServer: true },
})
