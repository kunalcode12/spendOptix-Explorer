import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/invariants/**/*.test.ts", "tests/oracle/**/*.test.ts"],
    environment: "node",
    testTimeout: 60_000,
    // Vitest 5 caches transformed modules on disk by default. Here a stale entry made a test file load a
    // second copy of Vitest ("Cannot read properties of undefined (reading 'config')" at describe), so
    // every run transforms afresh; the suite takes under a second either way.
    fsModuleCache: false,
  },
});
