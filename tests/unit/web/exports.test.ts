import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PDFDocument } from "pdf-lib";
import { JSDOM } from "jsdom";
import type { DatabaseGraph } from "../../../shared/contracts/graph.js";
import { prepareCatalogExport } from "../../../web/exports.js";
import { diagramPdf } from "../../../web/exports/pdf.js";
import { diagramSvg } from "../../../web/exports/svg.js";
import { downloadFile } from "../../../web/exports/download.js";
import { sceneBounds } from "../../../web/exports/scene.js";
import { schemaMarkdown } from "../../../web/exports/markdown.js";
import { schemaSql } from "../../../web/exports/sql.js";
import type { DiagramScene } from "../../../web/exports/scene.js";
import { createNodes } from "../../../web/graph.js";
import type { Relationship } from "../../../web/relationCanvasTypes.js";
import { fixture, table } from "../../support/fixtures.js";

function scene(): DiagramScene {
  const nodes = createNodes(fixture.tables, fixture).map((node, index) => ({
    ...node,
    position: { x: index * 2000, y: index * 1500 },
  }));
  const key = fixture.foreignKeys[0];
  assert.ok(key);
  const edge: Relationship = {
    id: "edge",
    source: "2",
    target: "1",
    sourceHandle: "source:owner_id:left",
    targetHandle: "target:id:right",
    data: {
      foreignKey: { ...key, name: "long <relationship> & 'quoted' \"name\"" },
      route: [
        { x: 1500, y: 40 },
        { x: 1000, y: 40 },
      ],
      label: { x: 800, y: 200, width: 80, height: 100 },
    },
  };
  return {
    title: "Relations",
    nodes,
    edges: [
      edge,
      {
        id: "missing",
        source: "gone",
        target: "gone",
        data: { foreignKey: key, route: [{ x: -100, y: -50 }] },
      },
      { id: "unrouted", source: "1", target: "2" },
    ],
    groups: [
      {
        key: "group",
        label: "Group & <one>",
        count: 3,
        hidden: false,
        x: 0,
        y: 0,
        width: 350,
        height: 150,
      },
    ],
  };
}

test("SVG exports route endpoints, labels and escaped captions while omitting hidden tables", () => {
  const value = scene();
  const first = value.nodes[0];
  assert.ok(first);
  first.data.displayName = 'Display & <name><script>alert("x")</script>';
  const hidden = value.nodes[2];
  assert.ok(hidden);
  hidden.hidden = true;
  hidden.data.displayName = "Hidden marker";
  const svg = diagramSvg(value);
  assert.match(svg, /Display &amp; &lt;name&gt;/);
  assert.match(svg, /Group &amp; &lt;one&gt;/);
  assert.match(svg, /&apos;/);
  assert.match(svg, /&quot;name&quot;/);
  const parsed = new JSDOM(svg, { contentType: "image/svg+xml" });
  try {
    assert.equal(parsed.window.document.querySelector("script"), null);
    assert.ok(
      parsed.window.document.documentElement.textContent?.includes("'quoted'"),
    );
    assert.ok(
      parsed.window.document.documentElement.textContent?.includes(
        first.data.displayName,
      ),
    );
  } finally {
    parsed.window.close();
  }
  assert.match(svg, /points="2000,1582.5 1500,1582.5/);
  assert.match(svg, /-100,-50/);
  assert.doesNotMatch(svg, /Hidden marker/);
  assert.ok(sceneBounds(value).x <= -135);
  assert.deepEqual(
    sceneBounds({ title: "Empty", nodes: [], edges: [], groups: [] }),
    { x: 0, y: 0, width: 600, height: 300 },
  );
  const noHandles = {
    ...value,
    edges: value.edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      ...(edge.data ? { data: edge.data } : {}),
    })),
  };
  assert.match(diagramSvg(noHandles), /polyline/);
});

test("PDF export draws grouped relationships over readable tiles and rejects unsupported fonts or excessive page counts", async () => {
  const font = new Uint8Array(
    await readFile(
      new URL(
        "../../../node_modules/@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff",
        import.meta.url,
      ),
    ),
  );
  const value = scene();
  const artifact = await prepareCatalogExport("pdf", {
    graph: fixture,
    scene: value,
    canvasMode: "relations",
    accessSvg: () => "",
    loadFont: async () => font,
  });
  assert.equal(artifact.filename, "database-diagram.pdf");
  assert.equal(artifact.mediaType, "application/pdf");
  assert.ok(artifact.data instanceof Uint8Array);
  const bytes = artifact.data;
  const document = await PDFDocument.load(bytes);
  assert.equal(document.getTitle(), value.title);
  assert.ok(document.getPageCount() > 1);
  assert.ok(
    document
      .getPages()
      .every((page) => page.getWidth() === 1190 && page.getHeight() === 842),
  );
  await assert.rejects(
    diagramPdf({ ...value, title: "Unsupported 🦄" }, font),
    /does not support one or more characters/,
  );
  await assert.rejects(
    diagramPdf(
      {
        title: "Large",
        nodes: [],
        edges: [],
        groups: [
          {
            key: "large",
            label: "Large",
            count: 0,
            hidden: false,
            x: 0,
            y: 0,
            width: 1_000_000,
            height: 1_000_000,
          },
        ],
      },
      font,
    ),
    /more than 100 readable PDF pages/,
  );
});

function schemaGraph(): DatabaseGraph {
  const base = table("1", 'accounts"`');
  const field = base.columns[0];
  assert.ok(field);
  base.columns = [
    { ...field, name: "always", identity: "a" },
    { ...field, name: "default", identity: "d" },
    {
      ...field,
      name: "generated",
      generated: "id + 1",
      defaultValue: "id + 2",
    },
    { ...field, name: "generated_missing", generated: "id + 3" },
    { ...field, name: "literal", defaultValue: "42", nullable: true },
  ];
  base.constraints = [
    {
      id: "unique",
      name: "unique_name",
      kind: "unique",
      columns: ["always"],
      definition: "UNIQUE (always)",
      deferrable: false,
      initiallyDeferred: false,
      validated: true,
      referencedTableId: null,
    },
  ];
  base.indexes = [
    {
      id: "primary",
      name: "primary",
      primary: true,
      unique: true,
      definition: "PRIMARY KEY (always)",
      columns: ["always"],
      method: "btree",
      predicate: null,
    },
    {
      id: "unique",
      name: "unique_name",
      primary: false,
      unique: true,
      definition: "UNIQUE INDEX unique_name (always)",
      columns: ["always"],
      method: "btree",
      predicate: null,
    },
    {
      id: "index",
      name: "other",
      primary: false,
      unique: false,
      definition: "CREATE INDEX other ON accounts (literal);  ",
      columns: ["literal"],
      method: "btree",
      predicate: null,
    },
  ];
  return {
    ...fixture,
    tables: [
      base,
      { ...table("v", "view"), kind: "view", definition: "SELECT 1;  " },
      {
        ...table("mv", "materialized"),
        kind: "materialized view",
        definition: "SELECT 2",
      },
      { ...table("hidden", "undefined_view"), kind: "view" },
    ],
    objects: [
      {
        id: "function",
        kind: "function",
        schema: "public",
        name: "identity",
        identity: "identity()",
        tableId: null,
        definition: "CREATE FUNCTION identity",
        attributes: [
          { name: "attribute|name", value: "<one>\n&two" },
          { name: "unknown", value: null },
        ],
        policy: null,
      },
      {
        id: "empty",
        kind: "sequence",
        schema: "public",
        name: "empty",
        identity: "empty",
        tableId: null,
        definition: null,
        attributes: [],
        policy: null,
      },
    ],
  };
}

test("schema SQL respects dialects, generated and identity columns, view definitions and constraint-owned indexes", () => {
  const graph = schemaGraph();
  const postgres = schemaSql(graph);
  assert.match(postgres, /"accounts""`"/);
  assert.match(
    postgres,
    /"always" integer GENERATED ALWAYS AS IDENTITY NOT NULL/,
  );
  assert.match(
    postgres,
    /"default" integer GENERATED BY DEFAULT AS IDENTITY NOT NULL/,
  );
  assert.match(
    postgres,
    /"generated" integer GENERATED ALWAYS AS \(id \+ 2\) STORED/,
  );
  assert.match(
    postgres,
    /"generated_missing" integer GENERATED ALWAYS AS \(\) STORED/,
  );
  assert.match(postgres, /"literal" integer DEFAULT 42/);
  assert.match(postgres, /CREATE VIEW "public"."view" AS\nSELECT 1;/);
  assert.match(
    postgres,
    /CREATE MATERIALIZED VIEW "public"."materialized" AS\nSELECT 2;/,
  );
  assert.doesNotMatch(
    postgres,
    /undefined_view|UNIQUE INDEX unique_name|PRIMARY KEY \(always\)/,
  );
  assert.match(postgres, /CREATE INDEX other ON accounts \(literal\);\n/);
  assert.match(
    postgres,
    /-- function: public.identity\(\)\nCREATE FUNCTION identity/,
  );
  const mysql = schemaSql({
    ...graph,
    connection: { ...graph.connection, adapter: "mysql" },
  });
  assert.match(mysql, /`accounts"```/);
  assert.match(mysql, /`always` integer AUTO_INCREMENT/);
  assert.match(mysql, /GENERATED ALWAYS AS \(id \+ 1\) STORED/);
  assert.match(mysql, /ALTER TABLE .* ADD CREATE INDEX other/);
});

test("Markdown exports escape table syntax and preserve nullable, key and unknown metadata", () => {
  const markdown = schemaMarkdown(schemaGraph());
  assert.match(markdown, /\| literal \| integer \| Yes \| Yes \|/);
  assert.match(markdown, /attribute\\\|name: &lt;one&gt; &amp;two/);
  assert.match(markdown, /unknown: Unknown/);
  assert.match(
    schemaMarkdown(fixture),
    /\| owner_id \| integer \| Yes \| No \|/,
  );
});

test("downloads preserve text or binary content and release their object URLs after use", async (context) => {
  const old = Object.getOwnPropertyDescriptor(globalThis, "document");
  const links: {
    href: string;
    download: string;
    clicked: boolean;
    click(): void;
  }[] = [];
  const blobs: Blob[] = [];
  const revoked: string[] = [];
  context.mock.method(URL, "createObjectURL", (blob: Blob) => {
    blobs.push(blob);
    return "blob:download-" + blobs.length;
  });
  context.mock.method(URL, "revokeObjectURL", (url: string) => {
    revoked.push(url);
  });
  context.mock.timers.enable({ apis: ["setTimeout"] });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      createElement: (tag: string) => {
        assert.equal(tag, "a");
        const link = {
          href: "",
          download: "",
          clicked: false,
          click() {
            this.clicked = true;
          },
        };
        links.push(link);
        return link;
      },
    },
  });
  try {
    downloadFile("schema.txt", "metadata", "text/plain");
    downloadFile(
      "diagram.bin",
      new Uint8Array([0, 1, 255]),
      "application/octet-stream",
    );
    assert.deepEqual(
      links.map(({ href, download, clicked }) => ({ href, download, clicked })),
      [
        { href: "blob:download-1", download: "schema.txt", clicked: true },
        { href: "blob:download-2", download: "diagram.bin", clicked: true },
      ],
    );
    assert.equal(await blobs[0]?.text(), "metadata");
    assert.deepEqual(
      new Uint8Array(await (blobs[1]?.arrayBuffer() ?? new ArrayBuffer(0))),
      new Uint8Array([0, 1, 255]),
    );
    assert.deepEqual(revoked, []);
    context.mock.timers.tick(1000);
    assert.deepEqual(revoked, ["blob:download-1", "blob:download-2"]);
  } finally {
    if (old) Object.defineProperty(globalThis, "document", old);
    else Reflect.deleteProperty(globalThis, "document");
  }
});

test("catalog exports preserve names, media types and selected access SVG without loading a PDF font", async () => {
  let loads = 0;
  const context = {
    graph: fixture,
    scene: scene(),
    canvasMode: "relations" as const,
    accessSvg: () => "<svg>access</svg>",
    loadFont: async () => {
      loads++;
      return new Uint8Array();
    },
  };
  for (const [format, filename, mediaType] of [
    ["json", "database-schema.json", "application/json"],
    ["svg", "database-diagram.svg", "image/svg+xml"],
    ["sql", "database-schema.sql", "text/plain"],
    ["markdown", "database-schema.md", "text/markdown"],
  ] as const) {
    const artifact = await prepareCatalogExport(format, context);
    assert.equal(artifact.filename, filename);
    assert.equal(artifact.mediaType, mediaType);
    assert.equal(typeof artifact.data, "string");
    assert.ok(artifact.data.length > 0);
  }
  const access = await prepareCatalogExport("svg", {
    ...context,
    canvasMode: "access",
  });
  assert.equal(access.data, "<svg>access</svg>");
  await assert.rejects(
    prepareCatalogExport("pdf", { ...context, canvasMode: "access" }),
    /Choose SVG to export the access diagram/,
  );
  assert.equal(loads, 0);
});
