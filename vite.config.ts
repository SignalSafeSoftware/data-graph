import { gridChunks } from "@signalsafe/data-table/gridChunks";
import { defineConfig, parseSync } from "vite";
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

// Fontkit bundles its static character maps and dictionaries into its sole
// entry. Give the bundler independent data modules without changing font code.
export function fontTables() {
  const tables = new Map<string, string>();
  return {
    name: "fontkit-tables",
    apply: "build" as const,
    enforce: "pre" as const,
    transform(source: string, id: string) {
      if (!id.endsWith("/@pdf-lib/fontkit/dist/fontkit.es.js")) return;
      let cursor = 0;
      let result = "";
      for (const statement of parseSync(id, source).program.body) {
        if (
          statement.type !== "VariableDeclaration" ||
          statement.end - statement.start < 500
        )
          continue;
        const [entry] = statement.declarations;
        if (
          !entry?.init ||
          entry.id.type !== "Identifier" ||
          statement.declarations.length !== 1
        )
          continue;
        const value = source.slice(entry.init.start, entry.init.end);
        try {
          JSON.parse(value);
        } catch {
          continue;
        }
        const tableId = id + "?font-table=" + entry.id.name;
        tables.set(tableId, "export default " + value + ";");
        result +=
          source.slice(cursor, statement.start) +
          "import " +
          entry.id.name +
          " from " +
          JSON.stringify(tableId) +
          ";";
        cursor = statement.end;
      }
      return result + source.slice(cursor);
    },
    load(id: string) {
      return tables.get(id);
    },
  };
}

export default defineConfig({
  plugins: [
    gridChunks(parseSync),
    react(),
    browserDependencyBoundary,
    fontTables(),
  ],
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
