import { test } from "node:test";
import assert from "node:assert/strict";
import {
  executeSql,
  resultQuery,
} from "../../../server/database/sql/execute.js";
import { sqlRequestSchema, sqlResultSchema } from "../../../shared/sql.js";
import { singleResultStatement } from "../../../server/database/sql/statement.js";
import { fixture } from "../../support/fixtures.js";
import { createApp } from "../../../server/app.js";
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
test("SQL boundary tokens preserve escaped quotes, dollar tags and dialect-specific comments", () => {
  const quoted = [
    "SELECT 'it''s;still' AS name",
    'SELECT "a"";b" FROM "t"',
    "SELECT `a``;b` FROM `t`",
    "SELECT $body_1$); WITH x; $body_1$ AS value",
    "SELECT named$tag$ AS name",
    "/* before */ SELECT (1)",
  ];
  for (const sql of quoted) assert.equal(singleResultStatement(sql + ";"), sql);
  assert.equal(
    singleResultStatement("SELECT 1; /* trailing ; ) */"),
    "SELECT 1",
  );
  assert.equal(
    singleResultStatement("SELECT 1 # ignored ; )\n;", true),
    "SELECT 1 # ignored ; )\n",
  );
  assert.equal(
    singleResultStatement("SELECT 1-- comment\n;", true),
    "SELECT 1-- comment\n",
  );
  for (const sql of [
    "SELECT $tag$never closed",
    "SELECT 1 /* unclosed",
    "SELECT 1 /*M! executable */",
    "SELECT 'back\\slash'",
    'SELECT "unclosed',
    "SELECT `unclosed",
  ])
    assert.throws(() => singleResultStatement(sql));
});
test("SQL results retain driver dates, binary bytes, JSON and scalar values", async () => {
  const values = {
    date: new Date("2026-01-02T03:04:05.000Z"),
    bytes: Buffer.from([0, 127, 255]),
    json: { name: "record", values: [1, true] },
    big: 12345678901234567890n,
    flag: false,
    count: 42,
    empty: null,
    absent: undefined,
  };
  const result = await executeSql(
    {
      query: async () => ({
        rows: [values],
        fields: Object.keys(values).map((name) => ({ name })),
      }),
      connect: async () => {},
      end: async () => {},
      on: () => {},
    },
    fixture.connection,
    "SELECT values",
  );
  assert.deepEqual(result.rows, [
    [
      "2026-01-02T03:04:05.000Z",
      "007fff",
      '{"name":"record","values":[1,true]}',
      "12345678901234567890",
      "false",
      "42",
      null,
      null,
    ],
  ]);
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

test("SQL result fallback names and unusual scalar values remain bounded and preserve rollback", async () => {
  const calls: string[] = [];
  const callable = () => "example";
  const client = {
    connect: async () => {},
    end: async () => {},
    on: () => {},
    query: async (sql: string) => {
      calls.push(sql);
      return {
        rows: sql.startsWith("SELECT *")
          ? [{ function: callable, symbol: Symbol("example") }]
          : [],
      };
    },
  };
  const result = await executeSql(client, fixture.connection, "SELECT example");
  assert.deepEqual(result.columns, ["function", "symbol"]);
  assert.deepEqual(result.rows, [
    [Function.prototype.toString.call(callable), "Symbol(example)"],
  ]);
  const empty = await executeSql(
    { ...client, query: async () => ({ rows: [] }) },
    fixture.connection,
    "SELECT 1 WHERE FALSE",
  );
  assert.deepEqual(empty.columns, []);
  assert.deepEqual(empty.rows, []);
  for (const fields of [
    Array.from({ length: 201 }, (_, index) => ({ name: "c" + index })),
    [{ name: "duplicate" }, { name: "duplicate" }],
  ]) {
    await assert.rejects(
      executeSql(
        {
          ...client,
          query: async (sql) => {
            calls.push(sql);
            return { rows: [], fields };
          },
        },
        fixture.connection,
        "SELECT example",
      ),
      /more than 200|unique aliases/,
    );
    assert.equal(calls.at(-1), "ROLLBACK");
  }
  assert.throws(() => resultQuery(""), /Only read-only/);
});

test("SQL lexer handles a trailing MySQL comment and rejects a quoted token without a SELECT", () => {
  assert.equal(singleResultStatement("SELECT 1--", true), "SELECT 1--");
  assert.throws(
    () => singleResultStatement("$body$SELECT 1$body$"),
    /Only read-only/,
  );
});
