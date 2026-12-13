import { test } from "node:test";
import assert from "node:assert/strict";
import { reorderColumns } from "../../../web/ColumnOrderGrip.js";
import type { ColumnSetting } from "../../../web/columnSettings.js";
const columns: ColumnSetting[] = ["id", "name", "description"].map((name) => ({
  name,
  shown: name !== "id",
  alias: name === "name" ? "Category name" : "",
  sizing: "fixed",
  width: 240,
}));
test("reorders whole column settings in both directions without changing their values or input", () => {
  const down = reorderColumns(columns, "id", "description");
  assert.deepEqual(
    down.map((column) => column.name),
    ["name", "description", "id"],
  );
  assert.deepEqual(down[0], columns[1]);
  assert.deepEqual(reorderColumns(down, "id", "name"), columns);
  assert.deepEqual(
    columns.map((column) => column.name),
    ["id", "name", "description"],
  );
});
test("ignores invalid and stationary drop targets", () => {
  for (const [source, target] of [
    ["id", "id"],
    ["missing", "id"],
    ["id", "missing"],
  ]) {
    assert.deepEqual(
      reorderColumns(columns, source ?? "", target ?? ""),
      columns,
    );
  }
});
