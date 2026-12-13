import { test } from "node:test";
import assert from "node:assert/strict";
import { dataQuery, readData } from "../../../server/database/data.js";
import { dataRequestSchema, dataResponseSchema } from "../../../shared/data.js";
import { fixture, table } from "../../support/fixtures.js";
import { createApp } from "../../../server/app.js";
const graph = { ...fixture, tables: [table("selected", 'odd"table')] };
const input = {
  tableId: "selected",
  columns: ["id", "owner_id"],
  filters: [],
  sort: [],
  limit: 25,
  offset: 0,
};
test("data contract rejects invalid fields, duplicate columns, unsafe sizes and scalar coercion", () => {
  assert.ok(dataRequestSchema.safeParse(input).success);
  for (const change of [
    { limit: "25" },
    { limit: 101 },
    { offset: -1 },
    { sql: "DROP TABLE x" },
    { columns: [] },
    { columns: ["id", "id"] },
    { sort: [{ column: "id", direction: "ASC" }] },
  ])
    assert.equal(
      dataRequestSchema.safeParse({ ...input, ...change }).success,
      false,
    );
  assert.equal(
    dataResponseSchema.safeParse({
      columns: ["id"],
      rows: [["1", "2"]],
      limit: 25,
      offset: 0,
      hasMore: false,
    }).success,
    false,
  );
});
test("queries quote known identifiers and parameterize values on both engines", () => {
  for (const adapter of ["postgresql", "mysql"] as const) {
    const query = dataQuery(
      { ...graph, connection: { ...graph.connection, adapter } },
      {
        ...input,
        filters: [
          { column: "owner_id", operator: "contains", value: "%' OR 1=1 --_!" },
        ],
        sort: [{ column: "owner_id", direction: "desc" }],
      },
    );
    assert.doesNotMatch(query.sql, /OR 1=1/);
    assert.equal(query.values[0], "%!%' OR 1=1 --!_!!%");
    assert.match(query.sql, /DESC, .*id.* ASC/);
    assert.deepEqual(query.values.slice(-2), [26, 0]);
    assert.throws(() =>
      dataQuery(graph, { ...input, columns: ["id; DROP TABLE x"] }),
    );
    assert.throws(() => dataQuery(graph, { ...input, tableId: "missing" }));
  }
});
test("wide table queries preserve the shared character budget and lookahead row", () => {
  const columns = Array.from({ length: 200 }, (_, index) => ({
    name: "column_" + index,
    type: "text",
    nullable: true,
    primaryKey: false,
    defaultValue: null,
    comment: null,
    identity: "",
    generated: "",
  }));
  const query = dataQuery(
    { ...graph, tables: [{ ...table("selected", "wide_table"), columns }] },
    { ...input, columns: columns.map((column) => column.name), limit: 100 },
  );
  assert.equal(query.cellLimit, 50);
  assert.match(query.sql, /LEFT\(CAST\("column_0" AS text\), 51\)/);
  assert.deepEqual(query.values.slice(-2), [101, 0]);
});
test("data reader preserves NULL, empty strings and pagination without leaking extra rows", async () => {
  const result = await readData(
    {
      connect: async () => {},
      end: async () => {},
      on: () => {},
      query: async () => ({
        rows: [
          { cell_0: "1234567890123456789", cell_1: null },
          { cell_0: "", cell_1: "text" },
        ],
      }),
    },
    graph,
    { ...input, limit: 1 },
  );
  assert.deepEqual(result.rows, [["1234567890123456789", null]]);
  assert.equal(result.hasMore, true);
});
test("data endpoint requires authentication, strict requests and origin proof", async () => {
  const app = await createApp({ publicDirectory: "/nonexistent" });
  try {
    assert.equal(
      (await app.inject({ method: "POST", url: "/api/data", payload: input }))
        .statusCode,
      403,
    );
    const headers = { "x-database-graph-request": "1" };
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/api/data",
          payload: input,
          headers,
        })
      ).statusCode,
      401,
    );
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/api/data",
          payload: { ...input, limit: "25" },
          headers,
        })
      ).statusCode,
      400,
    );
  } finally {
    await app.close();
  }
});

test("data filters preserve null predicates, JSON ordering and stable fallback ordering", () => {
  const base = table("selected", "records");
  const value = {
    ...graph,
    tables: [
      {
        ...base,
        columns: base.columns.map((column) => ({
          ...column,
          primaryKey: false,
          type: column.name === "owner_id" ? "json" : column.type,
        })),
      },
    ],
  };
  const query = dataQuery(value, {
    ...input,
    filters: [
      { column: "id", operator: "isNull", value: "" },
      { column: "owner_id", operator: "isNotNull", value: "" },
      { column: "owner_id", operator: "startsWith", value: "a_%!" },
      { column: "id", operator: "equals", value: "1" },
      { column: "id", operator: "notEquals", value: "2" },
      { column: "id", operator: "greaterThan", value: "3" },
      { column: "id", operator: "lessThan", value: "4" },
    ],
    sort: [{ column: "owner_id", direction: "asc" }],
  });
  assert.match(query.sql, /"id" IS NULL AND "owner_id" IS NOT NULL/);
  assert.match(query.sql, /ORDER BY CAST\("owner_id" AS text\) ASC/);
  assert.deepEqual(query.values, ["a!_!%!!%", "1", "2", "3", "4", 26, 0]);
  assert.match(dataQuery(value, input).sql, /ORDER BY "id" ASC/);
  const noColumns = { ...value, tables: [{ ...base, columns: [] }] };
  assert.throws(() => dataQuery(noColumns, input), /Unknown column/);
});

test("data reader truncates oversized strings and rejects unexpected driver values", async () => {
  const client = {
    connect: async () => {},
    end: async () => {},
    on: () => {},
    query: async () => ({ rows: [{ cell_0: "x".repeat(10001), cell_1: "" }] }),
  };
  const result = await readData(client, graph, input);
  assert.equal(result.rows[0]?.[0], "x".repeat(10000) + "…");
  assert.equal(result.truncated, true);
  assert.equal(result.hasMore, false);
  await assert.rejects(
    readData(
      { ...client, query: async () => ({ rows: [{ cell_0: 1, cell_1: "" }] }) },
      graph,
      input,
    ),
    /Unexpected database value/,
  );
});
