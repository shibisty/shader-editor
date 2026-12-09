import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';

// PW_CHANNEL=chrome uses the installed Google Chrome instead of Playwright's Chromium.
const channel = process.env.PW_CHANNEL || undefined;

export default defineConfig({
  test: {
    projects: [
      {
        extends: true,
        test: { name: 'unit', include: ['test/unit/**/*.test.ts'], environment: 'node' },
      },
      {
        extends: true,
        test: {
          name: 'browser',
          include: ['test/browser/**/*.test.ts'],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({ launchOptions: { channel, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } }),
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
    coverage: {
      provider: 'v8',
      // Logic covered by the unit tests; the DOM / WebGL parts are covered by test/browser and test/e2e.
      include: ['src/**/*.ts'],
      exclude: ['src/main.ts', 'src/preview.ts', 'src/backgrounds.ts', 'src/app/!(bundle|settings|projects).ts'],
      thresholds: { lines: 80, functions: 70, branches: 70 },
      reporter: ['text-summary', 'html'],
    },
  },
});
