import { defineConfig } from "@playwright/test";

const baseURL = process.env.DEMO_URL || "http://127.0.0.1:3317";
const ml = "http://127.0.0.1:8317";
// The private merchant test mounts the Express router in the Playwright worker.
if (!process.env.DEMO_URL) process.env.ML_SERVICE_URL = ml;
export default defineConfig({
  testDir: "./tests/e2e",
  workers: 1,
  timeout: 120000,
  expect: { timeout: 75000 },
  use: {
    baseURL,
    channel: process.env.CHROME_CHANNEL,
    screenshot: "only-on-failure",
  },
  webServer: process.env.DEMO_URL
    ? undefined
    : [
        {
          command: "python3 -m uvicorn src.ml.service:app --port 8317",
          url: ml + "/ready",
          timeout: 90000,
        },
        ...[3317, 3318].map((port) => ({
          command: "node src/server/server.js",
          env: {
            PORT: String(port),
            ML_SERVICE_URL: port === 3317 ? ml : "http://127.0.0.1:1",
          },
          url: "http://127.0.0.1:" + port + "/health",
        })),
      ],
});
