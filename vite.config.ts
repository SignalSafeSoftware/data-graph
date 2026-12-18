import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { list } from "postcss";
import type { AtRule } from "postcss";

// These installed transitive tools are not part of the graph explorer's browser API.
// Keep their currently affected code outside the shipped module graph.
export const browserDependencyBoundary = {
  name: "graph-browser-dependency-boundary",
  moduleParsed({ id }: { id: string }) {
    if (
      /[\\/]node_modules[\\/](?:diff|flat|picomatch|uri-js)(?:[\\/]|$)/u.test(
        id,
      )
    )
      throw new Error(
        "Unexpected dependency in the browser module graph: " + id,
      );
  },
};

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
  plugins: [react(), browserDependencyBoundary],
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
  build: {
    rolldownOptions: {
      output: {
        strictExecutionOrder: true,
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            {
              name: "react",
              test: /node_modules\/(?:react|react-dom|scheduler)\//,
            },
            { name: "vendor", test: /node_modules\//, maxSize: 550_000 },
          ],
        },
      },
    },
    outDir: "dist/public",
    emptyOutDir: false,
  },
  server: { proxy: { "/api": "http://127.0.0.1:8080" } },
});
