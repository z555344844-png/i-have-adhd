import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["e2e/**/*.e2e.ts"],
    globalSetup: ["./e2e/setup.ts"],
    testTimeout: 30_000,
    hookTimeout: 90_000,
    // The server is a single shared resource; parallel files would race on it.
    fileParallelism: false,
  },
});
