import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PDFDocument } from "pdf-lib";
import { fixture } from "../../support/fixtures.js";
import {
  dependenciesFor,
  focusTableIds,
  relationKey,
} from "../../../web/catalog.js";
import { compareCatalogs } from "../../../web/comparison.js";
import { pushHistory, stepHistory } from "../../../web/history.js";
import {
  emptyLibrary,
  readLibrary,
  writeLibrary,
  LIBRARY_KEY,
} from "../../../web/workspaces.js";
import { healthFindings } from "../../../web/health.js";
import { diagramSvg } from "../../../web/exports/svg.js";
import { diagramPdf } from "../../../web/exports/pdf.js";
import { schemaSql } from "../../../web/exports/sql.js";
import { schemaMarkdown } from "../../../web/exports/markdown.js";
import { createNodes } from "../../../web/graph.js";

test("dependency impact handles cycles and depth; focused neighbors stop after one hop", () => {
  const graph = {
    ...fixture,
    dependencies: [
      {
        id: "a",
        source: "relation:1",
        target: "relation:2",
        kind: "catalog" as const,
        name: "uses",
      },
      {
        id: "b",
        source: "relation:2",
        target: "relation:3",
        kind: "catalog" as const,
        name: "uses",
      },
      {
        id: "c",
        source: "relation:3",
        target: "relation:1",
        kind: "catalog" as const,
        name: "uses",
      },
    ],
  };
  assert.deepEqual(
    dependenciesFor(graph, "relation:1", "references", 1).map(
      (item) => item.id,
    ),
    ["relation:2"],
  );
  assert.deepEqual(
    dependenciesFor(graph, "relation:1", "references", 8).map(
      (item) => item.id,
    ),
    ["relation:2", "relation:3"],
  );
  assert.equal(
    dependenciesFor(graph, "relation:1", "dependents", 1)[0]?.id,
    "relation:3",
  );
  const keys = [relationKey("public", "accounts")];
  assert.deepEqual([...focusTableIds(graph, keys, false)], ["1"]);
  assert.ok(focusTableIds(graph, keys, true).has("2"));
  assert.ok(!focusTableIds(graph, keys, true).has("3"));
});
test("comparison ignores OIDs and statistics but detects structural changes", () => {
  const renamed = {
    ...fixture,
    tables: fixture.tables.map((table) => ({
      ...table,
      id: "new-" + table.id,
    })),
    foreignKeys: fixture.foreignKeys.map((key) => ({
      ...key,
      id: "new-" + key.id,
      source: "new-" + key.source,
      target: "new-" + key.target,
    })),
    capturedAt: "2026-12-09T00:00:00.000Z",
    health: { statsResetAt: null, relations: [], indexes: [] },
  };
  assert.deepEqual(compareCatalogs(fixture, renamed), []);
  const changed = structuredClone(renamed);
  const column = changed.tables[0]?.columns[0];
  if (column) column.type = "bigint";
  assert.equal(
    compareCatalogs(fixture, changed).filter(
      (item) => item.change === "changed",
    ).length,
    1,
  );
});
test("selection history truncates forward branches and deduplicates selections", () => {
  const history = { entries: [{ kind: "database" as const }], index: 0 };
  const first = pushHistory(history, { kind: "table", tableId: "1" });
  assert.equal(
    pushHistory(first, { kind: "table", tableId: "1" }).entries.length,
    2,
  );
  const branch = pushHistory(stepHistory(first, -1), {
    kind: "table",
    tableId: "2",
  });
  assert.equal(branch.entries.length, 2);
  assert.deepEqual(branch.entries[1], { kind: "table", tableId: "2" });
  assert.equal(stepHistory(branch, 99).index, 1);
});
test("removed local features are discarded without losing library data; invalid/quota-limited storage is preserved", () => {
  const values = new Map<string, string>();
  const store = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
  const library = {
    ...emptyLibrary(),
    diagrams: [
      {
        id: "diagram",
        name: "Saved diagram",
        connectionKey: "db",
        keys: [],
        neighbors: false,
      },
    ],
  };
  values.set(
    LIBRARY_KEY,
    JSON.stringify({
      ...library,
      profiles: [fixture.connection],
      lastProfile: fixture.connection,
      bookmarks: [
        {
          connectionKey: "old",
          label: "old table",
          selection: { kind: "table", tableId: "1" },
        },
      ],
    }),
  );
  assert.deepEqual(readLibrary(store), library);
  assert.deepEqual(JSON.parse(values.get(LIBRARY_KEY) ?? "null"), library);
  values.set(LIBRARY_KEY, "corrupt");
  assert.throws(() => readLibrary(store));
  assert.equal(values.get(LIBRARY_KEY), "corrupt");
  const quota = {
    ...store,
    setItem: () => {
      throw new Error("quota");
    },
  };
  assert.throws(() => writeLibrary(quota, emptyLibrary()));
  assert.equal(values.get(LIBRARY_KEY), "corrupt");
});
test("metadata insights distinguish unknown scan counts from zero", () => {
  const graph = structuredClone(fixture);
  graph.health.indexes = [
    { tableId: "1", indexId: "idx", scans: null, sizeBytes: null, valid: null },
  ];
  assert.equal(healthFindings(graph).length, 0);
});
test("schema exports quote identifiers and escape markup; PDF is a readable standalone artifact", async () => {
  const graph = structuredClone(fixture);
  const table = graph.tables[0];
  assert.ok(table);
  table.name = 'a"<script>';
  const field = table.columns[0];
  assert.ok(field);
  field.name = 'id"x';
  assert.match(schemaSql(graph), /"a""<script>"/);
  assert.ok(!schemaMarkdown(graph).includes("<script>"));
  const scene = {
    title: "Schema <unsafe>",
    nodes: createNodes([table], graph),
    edges: [],
    groups: [],
  };
  const svg = diagramSvg(scene);
  assert.ok(!svg.includes("<script>"));
  assert.match(svg, /&lt;unsafe&gt;/);
  const font = new Uint8Array(
    await readFile(
      new URL(
        "../../../node_modules/@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff",
        import.meta.url,
      ),
    ),
  );
  const bytes = await diagramPdf(scene, font);
  const pdf = await PDFDocument.load(bytes);
  assert.ok(pdf.getPageCount() > 0);
  assert.equal(pdf.getTitle(), "Schema <unsafe>");
});

test("MySQL comparisons match the current database namespace by object name", () => {
  const before = structuredClone(fixture),
    after = structuredClone(fixture);
  before.connection = {
    ...before.connection,
    adapter: "mysql",
    database: "baseline",
  };
  after.connection = {
    ...after.connection,
    adapter: "mysql",
    database: "current",
  };
  before.tables = before.tables.map((table) => ({
    ...table,
    schema: "baseline",
  }));
  after.tables = after.tables.map((table) => ({ ...table, schema: "current" }));
  assert.deepEqual(compareCatalogs(before, after), []);
});
test("diagram bounds include external labels and collapsed group headers", async () => {
  const { sceneBounds } = await import("../../../web/exports/scene.js");
  const scene = {
    title: "Collapsed groups",
    nodes: [],
    edges: [],
    groups: [
      {
        key: "x",
        label: "Content",
        count: 3,
        x: -400,
        y: -200,
        width: 340,
        height: 50,
        hidden: true,
      },
    ],
  };
  const bounds = sceneBounds(scene);
  assert.ok(bounds.x < -400 && bounds.y < -200);
  assert.match(diagramSvg(scene), />Content</);
});
