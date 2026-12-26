// The browser tests: `npm run e2e` builds the site, starts it twice (without and with the AI), and walks through it.
import { defineConfig } from "@playwright/test";

const PLAIN = 3311, WITH_AI = 3312;
// GitHub's machines have no graphics card, so there the processor draws the 3D city, about four times slower.
const slow = !!process.env.CI;

const server = (port: number, settings: Record<string, string>) => ({
  command: `node node_modules/next/dist/bin/next start -p ${port}`,
  url: `http://localhost:${port}/api/ai`,
  reuseExistingServer: false,
  env: {
    // Puts a pretend internet in the place of the real one. The warning is about package.json having no "type".
    NODE_OPTIONS: "--import ./tests/e2e/pretend.ts --disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
    NEXT_TELEMETRY_DISABLED: "1",
    // Empty, so the real keys in .env.local are never loaded.
    GOOGLE_GENERATIVE_AI_API_KEY: "", GOOGLE_GENERATIVE_AI_BASE_URL: "", AI_MODEL: "", SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "", GITHUB_TOKEN: "",
    ...settings,
  },
});

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "test-results",
  fullyParallel: true,
  workers: slow ? 2 : 3,
  timeout: slow ? 120_000 : 30_000,
  expect: { timeout: slow ? 20_000 : 5000 },
  forbidOnly: slow,
  reporter: "list",
  use: {
    channel: "chrome", // the Chrome that's already on the computer, so there's nothing to download
    viewport: { width: 1280, height: 800 },
    contextOptions: { reducedMotion: "reduce" }, // the city is there at once, instead of rising slowly
    launchOptions: { args: ["--enable-unsafe-swiftshader"] }, // draws 3D without a graphics card too
    trace: "retain-on-failure",
  },
  projects: [
    { name: "without AI", testIgnore: "ai.spec.ts", use: { baseURL: `http://localhost:${PLAIN}` } },
    { name: "with AI", testMatch: "ai.spec.ts", use: { baseURL: `http://localhost:${WITH_AI}` } },
  ],
  webServer: [
    server(PLAIN, {}),
    server(WITH_AI, { GOOGLE_GENERATIVE_AI_API_KEY: "pretend", SUPABASE_URL: "https://database.example", SUPABASE_SERVICE_ROLE_KEY: "pretend" }),
  ],
});
