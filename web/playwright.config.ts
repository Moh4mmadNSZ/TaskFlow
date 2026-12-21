import { defineConfig } from "@playwright/test";

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: "http://127.0.0.1:4173",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions: executablePath ? { executablePath } : undefined,
  },
  webServer: [
    {
      command:
        "bash -c 'rm -f /tmp/taskflow-e2e.db /tmp/taskflow-e2e.db-shm /tmp/taskflow-e2e.db-wal; cd .. && PORT=18080 DATABASE_PATH=/tmp/taskflow-e2e.db go run .'",
      url: "http://127.0.0.1:18080/health",
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: "pipe",
      stderr: "pipe",
    },
    {
      command: "npm run dev -- --host 127.0.0.1 --port 4173 --strictPort",
      url: "http://127.0.0.1:4173",
      reuseExistingServer: false,
      timeout: 120_000,
      env: { VITE_API_PROXY_TARGET: "http://127.0.0.1:18080" },
      stdout: "pipe",
      stderr: "pipe",
    },
  ],
});
