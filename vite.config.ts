import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { list } from "postcss";
import type { AtRule } from "postcss";

function isGoogleFontsImport(params: string): boolean {
  const [token] = list.space(params);
  if (!token) return false;
  const wrapped =
    token.slice(0, 4).toLowerCase() === "url(" && token.endsWith(")");
  let value = wrapped ? token.slice(4, -1).trim() : token;
  const quote = value[0];
  if (quote === '"' || quote === "'") {
    if (value.length < 2 || !value.endsWith(quote)) return false;
    value = value.slice(1, -1);
    if (value.includes(quote)) return false;
  } else if (!wrapped || /[\s"'()]/.test(value)) {
    return false;
  }
  // Leave CSS escapes to normal CSS processing rather than treating them as URL separators.
  if (!value || value.includes("\\")) return false;
  try {
    const url = new URL(value, "https://localhost");
    return (
      (url.protocol === "https:" || url.protocol === "http:") &&
      url.hostname === "fonts.googleapis.com"
    );
  } catch {
    return false;
  }
}

export default defineConfig({
  plugins: [react()],
  resolve: {
    // React Flow also supports React 18; this React 19 host uses its built-in runtime.
    alias: [
      {
        find: /^react-compiler-runtime$/,
        replacement: "react/compiler-runtime",
      },
    ],
  },
  css: {
    postcss: {
      plugins: [
        {
          postcssPlugin: "self-contained-editor-fonts",
          AtRule: {
            import(rule: AtRule) {
              if (isGoogleFontsImport(rule.params)) rule.remove();
            },
          },
        },
      ],
    },
  },
  build: { outDir: "dist/public", emptyOutDir: false },
  server: { proxy: { "/api": "http://127.0.0.1:8080" } },
});
