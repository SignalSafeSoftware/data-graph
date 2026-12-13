import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dataPage,
  dataRowsPageSchema,
  tableDataRequest,
} from "../../../web/dataTableAdapter.js";
import { dataRequestSchema } from "../../../shared/data.js";
test("ecosystem table query preserves server filtering, sort priority, null/empty and pagination", () => {
  const input = tableDataRequest("table", ["id", "name"], {
    page: 2,
    pageSize: 25,
    sort: [
      { column: "name", direction: "desc" },
      { column: "id", direction: "asc" },
    ],
    filters: [
      { column: "name", operator: "blank" },
      { column: "name", operator: "empty" },
      { column: "name", operator: "notEqual", value: "hello" },
    ],
  });
  assert.equal(dataRequestSchema.safeParse(input).success, true);
  assert.equal(input.offset, 50);
  assert.deepEqual(
    input.filters.map((item) => [item.operator, item.value]),
    [
      ["isNull", ""],
      ["equals", ""],
      ["notEquals", "hello"],
    ],
  );
  assert.equal(input.sort[0]?.column, "name");
  assert.throws(() =>
    tableDataRequest("table", ["id"], {
      page: 0,
      pageSize: 25,
      sort: [],
      filters: [{ column: "id", operator: "inRange", value: 1, to: 5 }],
    }),
  );
});
test("server page adapter marks totals unknown and validates cached values", () => {
  const page = dataPage({
    columns: ["id", "name"],
    rows: [["9007199254740993", null]],
    hasMore: true,
    truncated: false,
    offset: 50,
    limit: 25,
  });
  assert.equal(page.total, null);
  assert.equal(page.hasNext, true);
  assert.deepEqual(page.rows[0]?.values, ["9007199254740993", null]);
  assert.equal(
    dataRowsPageSchema.safeParse({
      ...page,
      rows: [{ id: "1", values: [123] }],
    }).success,
    false,
  );
});
