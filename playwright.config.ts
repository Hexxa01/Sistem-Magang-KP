import {defineConfig} from '@playwright/test';
export default defineConfig({
  testDir:'tests',testMatch:'*.spec.ts',workers:1,timeout:120000,expect:{timeout:12000},
  use:{baseURL:process.env.TEST_WEB_URL||'http://localhost:3000',headless:true,actionTimeout:20000,
    launchOptions:process.env.TEST_CHROMIUM?{executablePath:process.env.TEST_CHROMIUM}:undefined},
});
