import { test } from "node:test";
import assert from "node:assert/strict";
import { executeSql, resultQuery } from "../server/sql.js";
import { sqlRequestSchema, sqlResultSchema } from "../shared/sql.js";
import { singleResultStatement } from "../server/sqlStatement.js";
import { fixture } from "./fixtures.js";
import { createApp } from "../server/app.js";
test("SQL request and result contracts reject coercion, extra fields and mismatched rows", () => {
  assert.ok(sqlRequestSchema.safeParse({ sql: "SELECT 1" }).success);
  for (const value of [
    { sql: 1 },
    { sql: null },
    {},
    { sql: "" },
    { sql: "a".repeat(20001) },
    { sql: "SELECT 1", write: true },
  ])
    assert.equal(sqlRequestSchema.safeParse(value).success, false);
  assert.equal(
    sqlResultSchema.safeParse({
      columns: ["x"],
      rows: [[]],
      hasMore: false,
      truncated: false,
      durationMs: 1,
    }).success,
    false,
  );
});
test("single-query boundaries respect quotes and comments and reject breakout attempts", () => {
  for (const sql of [
    "SELECT 'a;b' AS value;",
    "WITH q AS (SELECT 1) SELECT * FROM q;",
    "-- comment\nSELECT 1; -- trailing ;",
    "SELECT $$); DELETE FROM x;$$ AS text",
  ])
    assert.match(resultQuery(sql), /^SELECT \* FROM/);
  for (const sql of [
    "DELETE FROM x",
    "SELECT 1; SELECT 2",
    "SELECT 1) q; DELETE FROM x; --",
    "SELECT 1 INTO OUTFILE '/tmp/x'",
    "SELECT 'broken",
    "SELECT (1",
    "SELECT 1 /*! INTO OUTFILE 'x' */",
    "SELECT 1 /* nested /* x */ */",
  ])
    assert.throws(() => resultQuery(sql));
  assert.throws(() =>
    singleResultStatement("SELECT 1--x) q; DELETE FROM x; --", true),
  );
  assert.throws(() =>
    singleResultStatement("SELECT $x$) q; DELETE FROM x; --$x$", true),
  );
});
test("SQL execution uses read-only transactions, bounded rows and rollback on failure", async () => {
  const calls: string[] = [];
  const client = {
    query: async (sql: string) => {
      calls.push(sql);
      return {
        rows: sql.startsWith("SELECT *")
          ? Array.from({ length: 101 }, (_, id) => ({
              id,
              value: "x".repeat(12000),
            }))
          : [],
        fields: [{ name: "id" }, { name: "value" }],
      };
    },
    connect: async () => {},
    end: async () => {},
    on: () => {},
  };
  const result = await executeSql(
    client,
    fixture.connection,
    "SELECT id, value FROM example;",
  );
  assert.equal(result.rows.length, 100);
  assert.equal(result.hasMore, true);
  assert.equal(result.truncated, true);
  assert.equal(result.rows[0]?.[1]?.length, 5001);
  assert.equal(calls[0], "BEGIN READ ONLY");
  assert.match(calls[2] ?? "", /LIMIT 101$/);
  assert.equal(calls.at(-1), "ROLLBACK");
  const empty = await executeSql(
    {
      ...client,
      query: async () => ({ rows: [], fields: [{ name: "empty" }] }),
    },
    fixture.connection,
    "SELECT 1 WHERE false",
  );
  assert.deepEqual(empty.columns, ["empty"]);
  await assert.rejects(
    executeSql(
      {
        ...client,
        query: async (sql) => {
          calls.push(sql);
          if (sql.startsWith("SELECT *")) throw new Error("query failed");
          return { rows: [] };
        },
      },
      fixture.connection,
      "SELECT 1",
    ),
  );
  assert.equal(calls.at(-1), "ROLLBACK");
});
test("SQL endpoint requires same-origin proof, authentication and a strict body", async () => {
  const app = await createApp({ publicDirectory: "/nonexistent" });
  try {
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/api/sql",
          payload: { sql: "SELECT 1" },
        })
      ).statusCode,
      403,
    );
    const headers = { "x-database-graph-request": "1" };
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/api/sql",
          headers,
          payload: { sql: "SELECT 1" },
        })
      ).statusCode,
      401,
    );
    for (const payload of [
      { sql: 1 },
      { sql: null },
      { sql: "SELECT 1", extra: true },
    ])
      assert.equal(
        (
          await app.inject({
            method: "POST",
            url: "/api/sql",
            headers,
            payload,
          })
        ).statusCode,
        400,
      );
  } finally {
    await app.close();
  }
});
