import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveSelection, selectionKey } from "../web/selection.js";
import { fixture } from "./fixtures.js";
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
