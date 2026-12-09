import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3180";

export default defineConfig({
  testDir: "./e2e",
  use: { baseURL, channel: "chrome" },
  webServer: {
    command: "node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3180",
    url: baseURL,
    env: {
      PAGESPEED_API_KEY: "browser-test-only",
      UPSTASH_REDIS_REST_URL: "https://redis.example.test/",
      UPSTASH_REDIS_REST_TOKEN: "browser-test-only",
      AUDIT_DAILY_BUDGET: "100",
    },
  },
});
