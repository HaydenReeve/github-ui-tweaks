import { defineConfig } from 'playwright/test';

export default defineConfig({
  testDir: 'tests',
  // A busy machine can take several seconds to draw the first list.
  expect: { timeout: 15_000 },
});
