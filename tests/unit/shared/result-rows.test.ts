import { test } from "node:test";
import assert from "node:assert/strict";
import { dataResponseSchema } from "../../../shared/data.js";
import { sqlResultSchema } from "../../../shared/sql.js";
import { resultCellLimit } from "../../../shared/resultRows.js";

test("both result contracts retain matrix boundaries and endpoint-specific width errors", () => {
  const columns = Array.from({ length: 200 }, (_, index) => String(index));
  const row = ["x".repeat(10001), ...Array<string | null>(199).fill(null)];
  const matrix = { columns, rows: Array.from({ length: 100 }, () => row) };
  for (const [schema, envelope, widthMessage] of [
    [
      dataResponseSchema,
      { offset: 0, limit: 100 },
      "Row width does not match columns.",
    ],
    [
      sqlResultSchema,
      { durationMs: 0 },
      "Result row width does not match columns.",
    ],
  ] as const) {
    const result = { ...matrix, ...envelope, hasMore: false, truncated: true };
    assert.ok(schema.safeParse(result).success);
    for (const change of [
      { rows: [...matrix.rows, row] },
      { columns: [...columns, "overflow"] },
      { rows: [["x".repeat(10002), ...row.slice(1)]] },
      { rows: [[false, ...row.slice(1)]] },
      { hasMore: "false" },
      { rows: null },
      { extra: true },
    ])
      assert.equal(schema.safeParse({ ...result, ...change }).success, false);
    const invalidWidth = schema.safeParse({ ...result, rows: [[]] });
    assert.equal(invalidWidth.success, false);
    if (!invalidWidth.success)
      assert.equal(invalidWidth.error.issues[0]?.message, widthMessage);
  }
});

test("result contracts preserve their distinct column-name constraints", () => {
  const matrix = {
    columns: ["x".repeat(513)],
    rows: [[null]],
    hasMore: false,
    truncated: false,
  };
  assert.ok(
    dataResponseSchema.safeParse({ ...matrix, offset: 0, limit: 1 }).success,
  );
  assert.equal(
    sqlResultSchema.safeParse({ ...matrix, durationMs: 0 }).success,
    false,
  );
});

test("cell budgets cap individual values and scale to requested matrix size", () => {
  assert.equal(resultCellLimit(1, 100), 10000);
  assert.equal(resultCellLimit(200, 1), 5000);
  assert.equal(resultCellLimit(200, 100), 50);
  assert.equal(resultCellLimit(0, 100), 10000);
});
