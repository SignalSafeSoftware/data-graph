import assert from "node:assert/strict";
import { databaseClient } from "../../server/database/connections.js";
import { executeSql } from "../../server/database/sql/execute.js";
import { createApp } from "../../server/app.js";
import {
  loginSchema,
  connectionSchema,
} from "../../shared/contracts/connection.js";
import { sqlResultSchema } from "../../shared/sql.js";
export async function verifySql(
  raw: string,
  adapter: "postgresql" | "mysql",
  tls = false,
) {
  const url = new URL(raw);
  assert.equal(url.pathname, "/database_graph_test");
  const login = loginSchema.parse({
    adapter,
    host: url.hostname,
    port: Number(url.port),
    database: "database_graph_test",
    username: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    tls: tls ? "verify-full" : "disable",
  });
  const app = await createApp({ publicDirectory: "/nonexistent" });
  const headers = { "x-database-graph-request": "1" };
  try {
    const signed = await app.inject({
      method: "POST",
      url: "/api/login",
      headers,
      payload: login,
    });
    assert.equal(signed.statusCode, 200, signed.body);
    const connection = connectionSchema.parse(signed.json());
    const cookie = String(signed.headers["set-cookie"]).split(";")[0] ?? "";
    const run = (sql: string) =>
      app.inject({
        method: "POST",
        url: "/api/sql",
        headers: { ...headers, cookie },
        payload: { sql },
      });
    const response = await run("SELECT 42 AS answer");
    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(sqlResultSchema.parse(response.json()).rows, [["42"]]);
    const empty = await run("SELECT 1 AS empty_result WHERE 1=0");
    assert.deepEqual(sqlResultSchema.parse(empty.json()).columns, [
      "empty_result",
    ]);
    assert.deepEqual(sqlResultSchema.parse(empty.json()).rows, []);
    const bounded = await run(
      "WITH RECURSIVE n AS (SELECT 1 AS value UNION ALL SELECT value + 1 FROM n WHERE value < 102) SELECT value FROM n",
    );
    const boundedResult = sqlResultSchema.parse(bounded.json());
    assert.equal(boundedResult.rows.length, 100);
    assert.equal(boundedResult.hasMore, true);
    const failed = await run("SELECT * FROM signalsafe_missing_table_for_test");
    assert.equal(failed.statusCode, 400);
    assert.equal((await run("SELECT 1")).statusCode, 200);
    const rejectedStatements = [
      "DELETE FROM pg_class",
      "SELECT 1) q; SELECT 2; --",
      "SELECT 1; SELECT 2",
    ];
    await rejectedStatements.reduce(async (previous, sql) => {
      await previous;
      assert.equal((await run(sql)).statusCode, 400);
    }, Promise.resolve());
    const client = databaseClient(login);
    await client.connect();
    try {
      if (adapter === "postgresql") {
        const state = await executeSql(
          client,
          connection,
          "SELECT current_setting('transaction_read_only') AS read_only",
        );
        assert.deepEqual(state.rows, [["on"]]);
        await assert.rejects(
          executeSql(
            client,
            connection,
            "WITH changed AS (DELETE FROM pg_class RETURNING relname) SELECT * FROM changed",
          ),
          /top level/i,
        );
        await assert.rejects(
          executeSql(client, connection, "SELECT lo_create(0)"),
          /read-only/i,
        );
      } else {
        const variable = /mariadb/i.test(connection.serverVersion)
          ? "@@tx_read_only"
          : "@@transaction_read_only";
        const state = await executeSql(
          client,
          connection,
          `SELECT ${variable} AS read_only`,
        );
        assert.deepEqual(state.rows, [["1"]]);
      }
    } finally {
      await client.end();
    }
  } finally {
    await app.close();
  }
}
