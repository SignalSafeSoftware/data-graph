import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import type { AtRule } from "postcss";
export default defineConfig({
  plugins: [react()],
  css: {
    postcss: {
      plugins: [
        {
          postcssPlugin: "self-contained-editor-fonts",
          AtRule: {
            import(rule: AtRule) {
              if (/https?:\/\/fonts\.googleapis\.com/.test(rule.params))
                rule.remove();
            },
          },
        },
      ],
    },
  },
  build: { outDir: "dist/public", emptyOutDir: false },
  server: { proxy: { "/api": "http://127.0.0.1:8080" } },
});
