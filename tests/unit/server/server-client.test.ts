import assert from "node:assert/strict";
import { test } from "node:test";
import { Client } from "pg";
import { databaseClient } from "../../../server/database/connections.js";
import { MysqlClient } from "../../../server/database/mysql/client.js";
import { ZodError } from "zod";
import { fixture } from "../../support/fixtures.js";

test("PostgreSQL driver requests verified TLS and defaults an omitted database to postgres", async (context) => {
  let connected = false;
  context.mock.method(
    Client.prototype,
    "connect",
    async function (this: Client) {
      connected = true;
      assert.deepEqual(this.ssl, { rejectUnauthorized: true });
      assert.equal(this.database, "postgres");
      assert.equal(this.user, 'quoted "reader".雪\t\n');
      assert.equal(this.password, "unchanged\u0000password");
    },
  );
  context.mock.method(Client.prototype, "end", async () => {});
  const client = databaseClient({
    ...fixture.connection,
    database: "",
    username: 'quoted "reader".雪\t\n',
    password: "unchanged\u0000password",
    tls: "verify-full",
  });
  await client.connect();
  await client.end();
  assert.equal(connected, true);
});

test("central connection creation validates startup identifiers for both drivers", (context) => {
  const postgres = context.mock.method(
    Client.prototype,
    "connect",
    async () => {},
  );
  const mysql = context.mock.method(
    MysqlClient.prototype,
    "connect",
    async () => {},
  );
  for (const adapter of ["postgresql", "mysql"] as const) {
    for (const field of ["username", "database"] as const) {
      assert.throws(
        () =>
          databaseClient({
            ...fixture.connection,
            adapter,
            password: "test",
            [field]: "invalid\u0000identifier",
          }),
        (error: unknown) =>
          error instanceof ZodError &&
          error.issues.some((issue) => issue.path[0] === field),
      );
    }
  }
  assert.equal(postgres.mock.callCount(), 0);
  assert.equal(mysql.mock.callCount(), 0);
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
