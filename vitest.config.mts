import { defineConfig } from "vitest/config";
import path from "node:path";
import { loadEnv } from "vite";

export default defineConfig(() => ({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    env: loadEnv("test", process.cwd(), ""),
    fileParallelism: false,
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
  },
}));
