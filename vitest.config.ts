import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/**/*.test.ts", "apps/**/*.test.ts", "infra/**/*.test.ts", "scripts/**/*.test.ts"],
    environment: "node",
  },
});
