const { defineConfig } = require('@playwright/test');
module.exports = defineConfig({
  testMatch: 'browser-test.cjs',
  timeout: 120000,
  use: { headless: true },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: [
    {
      command: 'python3 -m http.server 8000 --bind 127.0.0.1',
      url: 'http://127.0.0.1:8000',
      reuseExistingServer: true
    },
    {
      command: 'node server/index.js',
      url: 'http://127.0.0.1:8787/health',
      reuseExistingServer: true,
      env: { PORT: '8787', HOST: '127.0.0.1', DATA_PATH: '/tmp/personatrace-browser-sync.json' }
    }
  ]
});
