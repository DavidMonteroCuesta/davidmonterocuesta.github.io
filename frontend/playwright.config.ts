import {defineConfig} from '@playwright/test'
export default defineConfig({
 testDir:'./e2e',
 workers:1,
 use:{baseURL:process.env.FORGE_TEST_URL||'http://127.0.0.1:3100',
   launchOptions:{executablePath:process.env.FORGE_CHROMIUM||undefined}},
})
