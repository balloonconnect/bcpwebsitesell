import { defineConfig } from "@playwright/test";

const viewports = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "tablet-1024", width: 1024, height: 768 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "mobile-390", width: 390, height: 844 },
  { name: "mobile-375", width: 375, height: 812 },
];

export default defineConfig({
  testDir: "./tests",
  testIgnore: "**/unit/**", // unit tests run with vitest (npm run test:unit)
  timeout: 45_000,
  fullyParallel: true,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:4173",
    // Uses a locally installed Chrome if present; otherwise run `npx playwright install chromium`.
    launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
  },
  projects: viewports.map((v) => ({
    name: v.name,
    use: { viewport: { width: v.width, height: v.height }, hasTouch: v.width < 800 },
  })),
  webServer: {
    command: "npx next build && python3 -m http.server 4173 --bind 127.0.0.1 --directory out",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
