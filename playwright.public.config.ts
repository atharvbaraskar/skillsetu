import {defineConfig} from '@playwright/test';
export default defineConfig({
  testDir:'./tests/public',
  workers:1,
  use:{baseURL:'http://127.0.0.1:55176',viewport:{width:390,height:844},reducedMotion:'reduce'},
  webServer:{
    command:'npm run start --workspace @skillsetu/web -- --port 55176',
    url:'http://127.0.0.1:55176/en',
    reuseExistingServer:false,
  },
});
