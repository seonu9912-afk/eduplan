import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    // PGlite loads the migration history in beforeAll on two-core CI runners.
    hookTimeout: 60_000,
  },
});
