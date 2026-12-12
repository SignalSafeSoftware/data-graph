import assert from "node:assert/strict";
import { test } from "node:test";
import { Client } from "pg";
import { databaseClient } from "../server/connections.js";
import { MysqlClient } from "../server/mysqlClient.js";
import { fixture } from "./fixtures.js";

test("PostgreSQL driver requests verified TLS and defaults an omitted database to postgres", async (context) => {
  let connected = false;
  context.mock.method(
    Client.prototype,
    "connect",
    async function (this: Client) {
      connected = true;
      assert.deepEqual(this.ssl, { rejectUnauthorized: true });
      assert.equal(this.database, "postgres");
    },
  );
  context.mock.method(Client.prototype, "end", async () => {});
  const client = databaseClient({
    ...fixture.connection,
    database: "",
    password: "test",
    tls: "verify-full",
  });
  await client.connect();
  await client.end();
  assert.equal(connected, true);
});

test("MySQL client rejects queries before connect and after idempotent close", async () => {
  const client = new MysqlClient({
    ...fixture.connection,
    adapter: "mysql",
    password: "test",
  });
  await assert.rejects(client.query("SELECT 1"), /Connection is closed/);
  await client.end();
  await client.end();
  await assert.rejects(client.query("SELECT 1"), /Connection is closed/);
});
