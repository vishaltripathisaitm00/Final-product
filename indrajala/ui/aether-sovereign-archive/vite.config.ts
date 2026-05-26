/// <reference types="vitest" />
import path from "node:path";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const apiTarget = env.VITE_API_PROXY ?? "http://127.0.0.1:4317";
  // The documentation engine (uploads, binary downloads, diagram render) is
  // served by the Rust backend directly — multipart streams through this
  // proxy cleanly, and the backend enforces auth itself. Everything else
  // still goes through the BFF.
  const backendTarget = env.VITE_BACKEND_PROXY ?? "http://127.0.0.1:8443";
  return {
    plugins: [react()],
    resolve: {
      alias: { "@": path.resolve(__dirname, "src") },
    },
    test: {
      globals: true,
      environment: "jsdom",
      setupFiles: "./src/test/setup.ts",
    },
    server: {
      host: true,
      port: 5173,
      strictPort: false,
      proxy: {
        // More specific keys first — Vite matches in declared order.
        "/api/v1/docs": { target: backendTarget, changeOrigin: true },
        "/api/v1/diagrams": { target: backendTarget, changeOrigin: true },
        "/api": { target: apiTarget, changeOrigin: true },
      },
    },
    build: {
      target: "es2022",
      sourcemap: false,
      cssCodeSplit: true,
      chunkSizeWarningLimit: 1300,
      rollupOptions: {
        output: {
          // Vite 8 / rolldown only accepts the function form of manualChunks.
          manualChunks(id: string) {
            if (id.includes("node_modules/three") || id.includes("@react-three")) {
              return "three";
            }
            if (id.includes("framer-motion")) return "motion";
            if (id.includes("@tanstack/react-query")) return "query";
          },
        },
      },
    },
  };
});
