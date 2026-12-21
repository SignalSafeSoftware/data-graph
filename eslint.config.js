import { defineConfig } from "eslint/config";
import babelParser from "@babel/eslint-parser";
import hooks from "eslint-plugin-react-hooks";

// Keep strict module parsing and the checks without verified Oxlint parity.
export default defineConfig(
  {
    ignores: [
      "dist/**",
      "node_modules/**",
      "artifacts/**",
      "coverage/**",
      ".coverage-v8/**",
      ".scannerwork/**",
    ],
  },
  {
    files: ["**/*.{js,mjs,cjs}"],
    rules: {
      "no-octal": "error",
      "no-dupe-args": "error",
    },
  },
  {
    files: ["**/*.{ts,tsx,mts,cts}"],
    languageOptions: {
      parser: babelParser,
      parserOptions: {
        requireConfigFile: false,
        babelOptions: {
          configFile: false,
          babelrc: false,
          parserOpts: { plugins: ["typescript", "jsx"] },
        },
      },
    },
    // Oxlint misidentifies reads through other instances in TestResizeObserver.
    rules: { "no-unused-private-class-members": "error" },
  },
  {
    files: ["web/**/*.ts", "web/**/*.tsx"],
    plugins: { "react-hooks": hooks },
    rules: {
      "react-hooks/config": "error",
      "react-hooks/gating": "error",
    },
  },
);
