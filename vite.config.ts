import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [tailwindcss()],
  // الكود مكتوب لـ React، ويُشغَّل بـ Preact لأنه أصغر بنحو 50 كيلوبايت في أول تحميل
  resolve: {
    alias: {
      "react/jsx-runtime": "preact/jsx-runtime",
      "react-dom/client": "preact/compat/client",
      "react-dom": "preact/compat",
      react: "preact/compat",
    },
  },
  oxc: { jsx: { runtime: "automatic", importSource: "preact" } },
  build: { target: "es2022", assetsInlineLimit: 0 },
  worker: { format: "es" },
  server: { host: "0.0.0.0", allowedHosts: true },
  test: { include: ["tests/unit/**/*.test.ts"], environment: "node" },
});
