import { defineConfig, devices, type ReporterDescription } from "@playwright/test";

const PORT = Number(process.env.ACME_PORT || 3100);
const isCI = !!process.env.CI;

// Workers inherit the env of the main process, so every process shares this run tag.
process.env.ACME_RUN_TAG ||= `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// Observer reporting is opt-in (STANTERPRISE_GRPC_ENABLED=true) and never runs for --list.
const observerEnabled =
  process.env.STANTERPRISE_GRPC_ENABLED?.toLowerCase() === "true" && !process.argv.includes("--list");

const reporter: ReporterDescription[] = [
  [isCI ? "dot" : "list"],
  ["json", { outputFile: process.env.PLAYWRIGHT_JSON_OUTPUT_NAME || "test-results/results.json" }],
  ["html", { open: "never" }],
];
if (isCI) reporter.push(["blob"]);
if (observerEnabled) {
  reporter.push([
    "@stanterprise/playwright-reporter",
    {
      // STANTERPRISE_GRPC_ADDRESS / STANTERPRISE_GRPC_HOST(+PORT) take precedence over these defaults.
      grpcHost: "grpc.observer.rocks",
      grpcPort: 443,
      grpcEnabled: true,
      grpcTimeout: 30_000,
      debug: process.env.STANTERPRISE_DEBUG === "true",
    },
  ]);
}

const e2e = { testDir: "./tests/e2e", dependencies: ["setup"] };

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 1,
  workers: process.env.WORKERS ? Number(process.env.WORKERS) : undefined,
  timeout: 30_000,
  expect: { timeout: 5_000 },
  reporter,
  metadata: {
    chaos: process.env.CHAOS === "off" ? "off" : "on",
    chaosRate: process.env.CHAOS_RATE || "1",
    runTag: process.env.ACME_RUN_TAG,
  },
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    testIdAttribute: "data-testid",
  },
  webServer: {
    command: "node app/server.mjs",
    url: `http://localhost:${PORT}/api/health`,
    env: { PORT: String(PORT) },
    reuseExistingServer: !isCI,
    stdout: "ignore",
    stderr: "pipe",
  },
  projects: [
    { name: "setup", testMatch: /.*\.setup\.ts/, teardown: "cleanup" },
    { name: "cleanup", testMatch: /.*\.teardown\.ts/ },
    { name: "chromium", ...e2e, grepInvert: /@mobile/, use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", ...e2e, grep: /@cross-browser/, use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", ...e2e, grep: /@cross-browser/, use: { ...devices["Desktop Safari"] } },
    { name: "mobile-chrome", ...e2e, grep: /@mobile/, use: { ...devices["Pixel 7"] } },
    { name: "api", testDir: "./tests/api", dependencies: ["setup"] },
  ],
});
