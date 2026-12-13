import { test } from "node:test";

import assert from "node:assert/strict";

import { resolveSelection, selectionKey } from "../../../web/selection.js";

import { schemaTableColumns } from "../../../web/schemaTableColumns.js";

import { richGraph } from "../../support/ui-fixtures.js";

test("selection resolution validates capability changes and degrades removed metadata at its owner", () => {
  const graph = richGraph();
  for (const selection of [
    { kind: "database" },
    { kind: "object", objectId: "policy" },
    { kind: "permissions" },
    { kind: "permission", objectId: "object" },
    { kind: "index", tableId: "1", objectId: "idx" },
    { kind: "constraint", tableId: "1", objectId: "check" },
  ] as const)
    assert.deepEqual(resolveSelection(graph, selection), selection);
  assert.equal(
    selectionKey({ kind: "index", tableId: "1", objectId: "a/b" }),
    "index:1:a%2Fb",
  );
  assert.equal(
    selectionKey({ kind: "constraint", tableId: "1", objectId: "a/b" }),
    "constraint:1:a%2Fb",
  );
  graph.provider.capabilities.objects = [];
  graph.provider.capabilities.permissions = false;
  graph.provider.capabilities.indexes = false;
  graph.provider.capabilities.constraints = [];
  for (const selection of [
    { kind: "object", objectId: "policy" },
    { kind: "permissions" },
    { kind: "permission", objectId: "object" },
  ] as const)
    assert.deepEqual(resolveSelection(graph, selection), { kind: "database" });
  for (const selection of [
    { kind: "index", tableId: "1", objectId: "idx" },
    { kind: "constraint", tableId: "1", objectId: "check" },
  ] as const)
    assert.deepEqual(resolveSelection(graph, selection), {
      kind: "table",
      tableId: "1",
    });
  graph.provider.capabilities.indexes = true;
  assert.deepEqual(
    resolveSelection(graph, {
      kind: "index",
      tableId: "1",
      objectId: "missing",
    }),
    { kind: "table", tableId: "1" },
  );
  const first = graph.tables[0];
  assert.ok(first);
  const ordinal = schemaTableColumns(first, graph).find(
    (column) => column.id === "ordinal",
  );
  assert.ok(ordinal);
  assert.equal(
    ordinal.value({
      ...(first.columns[0] ?? assert.fail("missing column")),
      name: "refreshed-away",
    }),
    0,
  );
});
