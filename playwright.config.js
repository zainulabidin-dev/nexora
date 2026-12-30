import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

// E2E runs against the persistent server (Express + Socket.io) serving the
// production client build, in seeded in-memory demo mode. No MongoDB or
// secrets are required. The client is built with VITE_SERVER_URL pointing at
// the same origin so it uses Socket.io instead of the Vercel polling mode.
// Note: the webServer command uses POSIX env syntax (Linux/macOS/CI).
const PORT = 4173;
const BASE_URL = `http://127.0.0.1:${PORT}`;

// The installed @playwright/test may expect a newer browser revision than
// the one in the local cache (e.g. expects chromium_headless_shell-1260
// while only -1259 is downloaded). Prefer an explicit env override, then
// the newest cached Chromium/headless-shell executable; if none is found,
// fall back to Playwright's own resolution (which errors with install
// instructions when the browser is genuinely missing).
function findChromiumExecutable() {
  const fromEnv = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  const cacheDir = path.join(homedir(), '.cache', 'ms-playwright');
  if (!existsSync(cacheDir)) return undefined;
  const candidates = [];
  for (const entry of readdirSync(cacheDir)) {
    const match = entry.match(/^chromium(?:_headless_shell)?-(\d+)$/);
    if (!match) continue;
    for (const relative of [
      'chrome-headless-shell-linux64/chrome-headless-shell',
      'chrome-linux/chrome',
      'chrome-linux64/chrome',
    ]) {
      const candidate = path.join(cacheDir, entry, relative);
      if (existsSync(candidate)) candidates.push({ revision: Number(match[1]), candidate });
    }
  }
  candidates.sort((a, b) => b.revision - a.revision);
  return candidates[0]?.candidate;
}

const executablePath = findChromiumExecutable();

export default defineConfig({
  testDir: './tests/e2e',
  // The main flow registers two accounts (bcrypt) and drives two browser
  // contexts through rooms/DM/files; 30s is not enough on a slow machine.
  timeout: 180_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  // Keep traces/screenshots out of the repo tree.
  outputDir: path.join(homedir(), '.cache', 'nexora-e2e-results'),
  use: {
    baseURL: BASE_URL,
    actionTimeout: 15_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command:
      `VITE_SERVER_URL=${BASE_URL} npm run build && ` +
      `PORT=${PORT} CLIENT_ORIGIN=${BASE_URL} node server/src/index.js`,
    url: `${BASE_URL}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
