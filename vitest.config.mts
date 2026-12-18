import { defineConfig } from "vitest/config";
import path from "node:path";
import { loadEnv } from "vite";

export default defineConfig(() => ({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    env: loadEnv("test", process.cwd(), ""),
    fileParallelism: false,
    environment: "node",
    globalSetup: ["./src/test/global-setup.ts"],
    setupFiles: ["./src/test/setup-dom.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
  },
}));
