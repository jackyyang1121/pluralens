import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  workers: 1,
  timeout: 55000,
  use: {
    baseURL: process.env.TEST_BASE || 'http://127.0.0.1:18176',
    channel: process.env.TEST_CHANNEL || 'chrome',
    locale: 'zh-TW',
    screenshot: 'only-on-failure',
  },
})
