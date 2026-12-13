import { test } from "node:test";
import assert from "node:assert/strict";
import { columnHandle, tableHeight } from "../../../web/tableGeometry.js";
import { createEdges } from "../../../web/relationEdges.js";
import { createNodes, groupBounds } from "../../../web/graph.js";
import {
  visibleTables,
  filterCatalog,
} from "../../../web/catalogVisibility.js";
import { graphSchema } from "../../../shared/contracts/graph.js";
import { loginSchema } from "../../../shared/contracts/connection.js";
import { fixture } from "../../support/fixtures.js";
test("schema contract rejects extra login properties and incomplete composite keys", () => {
  assert.equal(
    loginSchema.safeParse({
      adapter: "postgresql",
      host: "db",
      port: 5432,
      database: "db",
      username: "user",
      password: "",
      tls: "disable",
      query: "DROP TABLE accounts",
    }).success,
    false,
  );
  assert.equal(
    graphSchema.safeParse({
      ...fixture,
      foreignKeys: [{ ...fixture.foreignKeys[0], targetColumns: ["id"] }],
    }).success,
    false,
  );
});
test("schema and neighborhood filters preserve relation identities across duplicate table names", () => {
  assert.deepEqual(
    visibleTables(fixture, "reporting", null, false).map((t) => t.id),
    ["3"],
  );
  assert.deepEqual(
    visibleTables(fixture, "", "1", true).map((t) => t.id),
    ["1", "2"],
  );
  assert.equal(
    createEdges(fixture, visibleTables(fixture, "reporting", null, false), null)
      .length,
    0,
  );
});
test("composite edges connect corresponding column handles and point toward referenced tables", () => {
  const edges = createEdges(fixture, fixture.tables, "1");
  assert.equal(edges.length, 2);
  assert.equal(edges[0]?.source, "2");
  assert.equal(edges[0]?.target, "1");
  assert.equal(edges[0]?.sourceHandle, columnHandle("owner_id", "source"));
  assert.equal(edges[1]?.targetHandle, columnHandle("owner_id", "target"));
  assert.notEqual(
    columnHandle("a:b", "source"),
    columnHandle("a%3Ab", "source"),
  );
});
test("automatic layout supports cycles, self references and disconnected relations", () => {
  const graph = {
    ...fixture,
    foreignKeys: [
      ...fixture.foreignKeys,
      {
        ...fixture.foreignKeys[0],
        id: "11",
        name: "cycle",
        source: "1",
        target: "2",
        sourceColumns: ["id"],
        targetColumns: ["id"],
        onDelete: "NO ACTION",
        onUpdate: "NO ACTION",
        definition: "cycle",
      },
      {
        id: "12",
        name: "self",
        source: "1",
        target: "1",
        sourceColumns: ["id"],
        targetColumns: ["id"],
        onDelete: "NO ACTION",
        onUpdate: "NO ACTION",
        definition: "self",
      },
    ],
  };
  const valid = graphSchema.parse(graph),
    nodes = createNodes(valid.tables, valid);
  assert.equal(nodes.length, 3);
  for (const n of nodes)
    assert.ok(Number.isFinite(n.position.x) && Number.isFinite(n.position.y));
  assert.notDeepEqual(nodes[0]?.position, nodes[2]?.position);
});
test("default catalog hides archive and migration tables and their edges without losing metadata", () => {
  const base = fixture.tables[0];
  assert.ok(base);
  const catalog = graphSchema.parse({
    ...fixture,
    tables: [
      ...fixture.tables,
      { ...base, id: "archive", schema: "workspace_content_archive" },
      {
        ...base,
        id: "conversion",
        schema: "lesson_document_archive",
        name: "v3_conversion",
      },
      { ...base, id: "migration", name: "alembic_version_customer" },
      { ...base, id: "business", name: "customer_archive_preferences" },
    ],
    foreignKeys: [
      ...fixture.foreignKeys,
      { ...fixture.foreignKeys[0], id: "archive-link", source: "archive" },
    ],
  });
  const filtered = filterCatalog(catalog, false);
  assert.deepEqual(
    filtered.tables.map((t) => t.id),
    [...fixture.tables.map((t) => t.id), "business"],
  );
  assert.deepEqual(filtered.foreignKeys, fixture.foreignKeys);
  assert.equal(filterCatalog(catalog, true), catalog);
  assert.equal(catalog.tables.length, fixture.tables.length + 4);
});

test("grouped layouts pack every table without overlaps and keep prefix groups in separate bands", () => {
  const base = fixture.tables[0];
  assert.ok(base);
  const tables = Array.from({ length: 80 }, (_, index) => ({
    ...base,
    id: String(index),
    name: (index < 36 ? "content_" : "training_") + index,
    columns: Array.from(
      { length: 1 + (index % 35) },
      () => base.columns[0],
    ).filter((c) => c !== undefined),
  }));
  const grouping = {
    enabled: true,
    rules: [
      { prefix: "content_", label: "Content" },
      { prefix: "training_", label: "Training" },
    ],
  };
  for (const orientation of ["rows", "columns"] as const) {
    const nodes = createNodes(tables, fixture, grouping, orientation);
    assert.equal(nodes.length, 80);
    assert.equal(new Set(nodes.map((n) => n.id)).size, 80);
    for (let i = 0; i < nodes.length; i++)
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i],
          b = nodes[j];
        assert.ok(a && b);
        assert.ok(
          a.position.x + 340 <= b.position.x ||
            b.position.x + 340 <= a.position.x ||
            a.position.y + tableHeight(a.data.table) <= b.position.y ||
            b.position.y + tableHeight(b.data.table) <= a.position.y,
          "Cards must not overlap",
        );
      }
    const first = nodes.filter((n) => n.data.table.name.startsWith("content_"));
    const second = nodes.filter((n) =>
      n.data.table.name.startsWith("training_"),
    );
    const axis = orientation === "rows" ? "y" : "x";
    assert.ok(
      Math.max(
        ...first.map(
          (n) =>
            n.position[axis] + (axis === "y" ? tableHeight(n.data.table) : 340),
        ),
      ) < Math.min(...second.map((n) => n.position[axis])),
    );
    const width = Math.max(...nodes.map((n) => n.position.x + 340));
    const height = Math.max(
      ...nodes.map((n) => n.position.y + tableHeight(n.data.table)),
    );
    assert.ok(
      width / height > 0.6 && width / height < 3,
      "Layout should not form a tower or strip",
    );
    assert.equal(groupBounds(nodes, grouping, new Set()).length, 2);
    assert.deepEqual(
      createNodes(tables, fixture, grouping, orientation),
      nodes,
    );
  }
  assert.deepEqual(createNodes([], fixture, grouping), []);
});

test("group borders contain measured and dragged cards and keep a restore header when hidden", () => {
  const base = fixture.tables[0];
  assert.ok(base);
  const tables = [
    { ...base, id: "a", name: "content_a" },
    { ...base, id: "b", name: "content_b" },
    { ...base, id: "c", name: "management_c" },
  ];
  const grouping = {
    enabled: true,
    rules: [
      { prefix: "content_", label: "Content" },
      { prefix: "management_", label: "Management" },
    ],
  };
  const nodes = createNodes(tables, fixture, grouping);
  const first = nodes[0];
  assert.ok(first);
  first.position = { x: 5000, y: 4000 };
  first.measured = { width: 340, height: 1500 };
  const frames = groupBounds(nodes, grouping, new Set());
  const content = frames.find((frame) => frame.label === "Content");
  assert.ok(content);
  assert.equal(content.count, 2);
  for (const node of nodes.filter((n) =>
    n.data.table.name.startsWith("content_"),
  )) {
    assert.ok(content.x < node.position.x && content.y < node.position.y);
    assert.ok(content.x + content.width > node.position.x + 340);
    assert.ok(
      content.y + content.height >
        node.position.y +
          (node.measured?.height ?? tableHeight(node.data.table)),
    );
  }
  const hidden = groupBounds(
    nodes,
    grouping,
    new Set(["prefix:content_"]),
  ).find((frame) => frame.label === "Content");
  assert.ok(hidden);
  assert.equal(hidden.hidden, true);
  assert.equal(hidden.width, 340);
  assert.equal(hidden.height, 50);
  assert.equal(hidden.x, content.x);
  assert.deepEqual(
    groupBounds(nodes, { ...grouping, enabled: false }, new Set()),
    [],
  );
});

test("collapsing and expanding group bands reflows surrounding groups in either direction", () => {
  const base = fixture.tables[0];
  assert.ok(base);
  const tables = Array.from({ length: 20 }, (_, index) => ({
    ...base,
    id: String(index),
    name:
      (index < 12 ? "content_" : index < 16 ? "management_" : "training_") +
      index,
  }));
  const graph = { ...fixture, tables };
  const grouping = {
    enabled: true,
    rules: [
      { prefix: "content_", label: "Content" },
      { prefix: "management_", label: "Management" },
      { prefix: "training_", label: "Training" },
    ],
  };
  for (const orientation of ["rows", "columns"] as const) {
    const full = createNodes(tables, graph, grouping, orientation);
    const collapsed = createNodes(
      tables,
      graph,
      grouping,
      orientation,
      new Set(["prefix:content_"]),
    );
    const axis = orientation === "rows" ? "y" : "x";
    const before = full.find((node) => node.id === "12"),
      after = collapsed.find((node) => node.id === "12");
    assert.ok(before && after);
    assert.ok(
      after.position[axis] < before.position[axis],
      "Following groups must move into the freed space",
    );
    const nextBefore = full.find((node) => node.id === "13"),
      nextAfter = collapsed.find((node) => node.id === "13");
    assert.ok(nextBefore && nextAfter);
    assert.equal(
      nextAfter.position[axis] - after.position[axis],
      nextBefore.position[axis] - before.position[axis],
    );
    assert.deepEqual(
      createNodes(tables, graph, grouping, orientation, new Set()),
      full,
    );
    assert.deepEqual(
      collapsed.map((node) => node.id),
      full.map((node) => node.id),
    );
    assert.notEqual(before.data.layoutKey, after.data.layoutKey);
  }
});
