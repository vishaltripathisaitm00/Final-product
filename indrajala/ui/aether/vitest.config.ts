import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { resolve } from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov"],
      exclude: ["node_modules", "src/test", "**/*.d.ts", "**/generated/**"],
    },
  },
  resolve: {
    alias: {
      "@": resolve(__dirname, "./src"),
    },
    // Allow vite to find packages from aether's own node_modules even when
    // the vitest runner binary lives outside this directory tree.
    modules: [
      resolve(__dirname, "node_modules"),
      "node_modules",
    ],
  },
});
