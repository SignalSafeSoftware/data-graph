import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveSelection, selectionKey } from "../../../web/selection.js";
import { fixture } from "../../support/fixtures.js";
test("column selections remain distinct from table selections and survive schema refresh", () => {
  const column = { kind: "column", tableId: "1", column: "id" } as const;
  assert.deepEqual(resolveSelection(fixture, column), column);
  assert.notEqual(
    selectionKey(column),
    selectionKey({ kind: "table", tableId: "1" }),
  );
  assert.notEqual(
    selectionKey({ kind: "column", tableId: "1", column: "a:b" }),
    selectionKey({ kind: "column", tableId: "1", column: "a%3Ab" }),
  );
});
test("a removed column falls back to its table; a removed table falls back to the database", () => {
  assert.deepEqual(
    resolveSelection(fixture, {
      kind: "column",
      tableId: "1",
      column: "removed",
    }),
    { kind: "table", tableId: "1" },
  );
  assert.deepEqual(
    resolveSelection(fixture, { kind: "table", tableId: "removed" }),
    { kind: "database" },
  );
});

test("existing supported indexes and constraints retain their exact selected identity", () => {
  const table = fixture.tables[0];
  assert.ok(table);
  const graph: typeof fixture = {
    ...fixture,
    tables: [
      {
        ...table,
        indexes: [
          {
            id: "index",
            name: "index",
            definition: "CREATE INDEX index",
            columns: ["id"],
            unique: false,
            method: "btree",
            predicate: null,
            primary: false,
          },
        ],
      },
    ],
  };
  const selection = {
    kind: "index",
    tableId: table.id,
    objectId: "index",
  } as const;
  assert.deepEqual(resolveSelection(graph, selection), selection);
});

test("canvas reselection preserves an existing inspector and different table selection resets its scope", async () => {
  const { selectCanvasTable } = await import("../../../web/selection.js");
  const previous = { kind: "column", tableId: "1", column: "id" } as const;
  assert.equal(selectCanvasTable(previous, "1"), previous);
  assert.deepEqual(selectCanvasTable(previous, "2"), {
    kind: "table",
    tableId: "2",
  });
  assert.deepEqual(selectCanvasTable({ kind: "database" }, "1"), {
    kind: "table",
    tableId: "1",
  });
});
