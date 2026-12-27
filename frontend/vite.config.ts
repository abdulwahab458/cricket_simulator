import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const configuredApiUrl = env.VITE_API_BASE_URL?.trim();
  const target =
    env.BACKEND_PROXY_TARGET ||
    (configuredApiUrl
      ? new URL(configuredApiUrl).origin
      : "http://localhost:3000");

  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        "/api": { target, changeOrigin: true },
        "/socket.io": { target, changeOrigin: true, ws: true },
      },
    },
    test: {
      environment: "jsdom",
      setupFiles: "./src/test/setup.ts",
      css: true,
      restoreMocks: true,
    },
  };
});
