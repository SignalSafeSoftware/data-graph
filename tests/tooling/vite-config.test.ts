import { test } from "node:test";
import assert from "node:assert/strict";
import postcss from "postcss";
import type { Result } from "postcss";
import type { Alias } from "vite";
import config, {
  browserDependencyBoundary,
  fontTables,
} from "../../vite.config.js";

test("the browser graph rejects affected transitive tool modules before shipping", () => {
  assert.ok(config.plugins?.includes(browserDependencyBoundary));
  for (const id of [
    "/project/node_modules/diff/lib/index.js",
    "/project/node_modules/flat/index.js",
    "C:\\project\\node_modules\\picomatch\\index.js",
    "/project/node_modules/eslint/node_modules/uri-js/dist/es5/uri.all.js",
    "/project/node_modules/flat",
  ])
    assert.throws(
      () => browserDependencyBoundary.moduleParsed({ id }),
      /Unexpected dependency in the browser module graph/,
    );
  for (const id of [
    "/project/node_modules/diffable/index.js",
    "/project/node_modules/flatten/index.js",
    "/project/node_modules/@signalsafe/content-editor-react/dist/EditorTabs.js",
    "/project/web/flat/index.js",
  ])
    assert.doesNotThrow(() => browserDependencyBoundary.moduleParsed({ id }));
});

async function processImport(params: string) {
  const options = config.css?.postcss;
  assert.ok(options && typeof options !== "string");
  const result = await postcss(options.plugins).process(
    `@import ${params};\nbody { color: red; }`,
    { from: undefined },
  );
  return result.css;
}

test("self-contained fonts remove imports whose parsed HTTP URL belongs to Google Fonts", async () => {
  for (const params of [
    '"https://fonts.googleapis.com/css2?family=Noto+Sans"',
    "'http://fonts.googleapis.com/css?family=Lato' screen",
    'url("https://fonts.googleapis.com/css2?family=Noto+Sans")',
    "url('https://fonts.googleapis.com/css2?family=Noto+Sans') layer(fonts)",
    "url(https://fonts.googleapis.com/css?family=Lato)",
    'URL( "HTTPS://FONTS.GOOGLEAPIS.COM:443/css2?family=Noto+Sans" )',
    'url("//fonts.googleapis.com/css2?family=Noto+Sans")',
  ]) {
    const result = await processImport(params);
    assert.equal(result.trim(), "body { color: red; }", params);
  }
});

test("font imports preserve other origins, embedded matches and invalid URLs", async () => {
  for (const params of [
    'url("https://fonts.googleapis.com.evil.example/css")',
    'url("https://evil.example/fonts.googleapis.com/css")',
    'url("https://evil.example/https://fonts.googleapis.com/css")',
    'url("https://fonts.googleapis.com@evil.example/css")',
    'url("https://evil.example/?next=https://fonts.googleapis.com/css")',
    'url("https://fonts.example/css?family=Noto+Sans")',
    'url("/fonts.css?next=https://fonts.googleapis.com/css")',
    'url("ftp://fonts.googleapis.com/css")',
    'url("http://[")',
    'url("fonts.googleapis.com/css")',
    'url("https://evil.example/font.css") screen and (name: fonts.googleapis.com)',
    '"https://evil.example/font.css" supports(url("https://fonts.googleapis.com/css"))',
    'url("https://fonts.googleapis.com\\@evil.example/css")',
    '"https://fonts.googleapis.com/css"suffix',
    'url("https://fonts.googleapis.com/css")suffix',
    'url("https://fonts.googleapis.com/css")suffix(other)',
    "url(https://fonts.googleapis.com/css invalid)",
    "https://fonts.googleapis.com/css",
  ]) {
    const result = await processImport(params);
    assert.equal(result, `@import ${params};\nbody { color: red; }`, params);
  }
});

test("React Flow uses the host React 19 compiler runtime through an exact alias", () => {
  function compilerAlias(value: Alias | string): value is Alias {
    return (
      typeof value !== "string" &&
      value.find instanceof RegExp &&
      value.find.test("react-compiler-runtime")
    );
  }
  const alias = Object.values(config.resolve?.alias ?? {}).find(compilerAlias);
  assert.ok(alias && alias.find instanceof RegExp);
  assert.equal(alias.replacement, "react/compiler-runtime");
  assert.equal(alias.find.test("react-compiler-runtime/dist/index.js"), false);
  assert.equal(alias.find.test("react-compiler-runtime-extra"), false);
});

test("malformed or empty import parameters remain available to normal CSS processing", async () => {
  const options = config.css?.postcss;
  assert.ok(options && typeof options !== "string");
  for (const params of [
    "",
    "   ",
    String.raw`"https://fonts.googleapis.com/has\"quote"`,
  ]) {
    const root = postcss.root();
    root.append(postcss.atRule({ name: "import", params }));
    const result: Result = await postcss(options.plugins).process(root, {
      from: undefined,
    });
    assert.equal(result.root.nodes.length, 1);
    assert.equal(result.root.first?.type, "atrule");
  }
});

test("font tables split only complete data literals from the PDF font engine", () => {
  const plugin = fontTables();
  const id = "/modules/@pdf-lib/fontkit/dist/fontkit.es.js";
  const value = JSON.stringify(["字".repeat(520)]);
  const before = "var marker = 1;\n";
  const after =
    "\nvar mapped = convert(" +
    value +
    ");var pair = " +
    value +
    ", second = 2;var [x] = " +
    value +
    ";var " +
    "v".repeat(512) +
    ";";
  const source = before + "var glyphs = " + value + ";" + after;
  assert.equal(plugin.transform(source, "other.js"), undefined);
  const ref = id + "?font-table=glyphs";
  assert.equal(
    plugin.transform(source, id),
    before + "import glyphs from " + JSON.stringify(ref) + ";" + after,
  );
  assert.equal(plugin.load(ref), "export default " + value + ";");
  assert.equal(plugin.load(id), undefined);
});
