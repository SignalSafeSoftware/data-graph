import assert from "node:assert/strict";
import { test } from "node:test";
import { Client } from "pg";
import { createApp } from "../../../server/app.js";
import { MysqlClient } from "../../../server/database/mysql/client.js";
import { Sessions } from "../../../server/sessions.js";
import type { Session } from "../../../server/sessions.js";
import {
  loginSchema,
  selectDatabaseSchema,
} from "../../../shared/contracts/connection.js";
import type { Login } from "../../../shared/contracts/connection.js";
import { fixture } from "../../support/fixtures.js";

const nul = "\u0000";
const invalidIdentifiers = [
  `${nul}database`,
  `database${nul}options${nul}search_path=other`,
  `database${nul}`,
];
const headers = { "x-database-graph-request": "1" };

function login(adapter: Login["adapter"]): Login {
  return {
    adapter,
    host: "localhost",
    port: adapter === "postgresql" ? 5432 : 3306,
    database: "graph_test",
    username: "reader",
    password: "test",
    tls: "disable",
  };
}

test("connection identifiers preserve quoting, Unicode, whitespace and password bytes", () => {
  const identifier = 'quoted "database".雪😀\t\n';
  for (const adapter of ["postgresql", "mysql"] as const) {
    const input = {
      ...login(adapter),
      database: identifier,
      username: identifier,
      password: `unchanged${nul}password`,
    };
    assert.deepEqual(loginSchema.parse(input), input);
    assert.deepEqual(selectDatabaseSchema.parse({ database: identifier }), {
      database: identifier,
    });
    assert.deepEqual(loginSchema.parse({ ...input, database: "" }), {
      ...input,
      database: "",
    });
    const withoutDatabase: Login = { ...input };
    delete withoutDatabase.database;
    assert.deepEqual(loginSchema.parse(withoutDatabase), withoutDatabase);
  }
});

test("all database startup-metadata schemas reject NUL at every position", () => {
  const input = login("postgresql");
  for (const value of invalidIdentifiers) {
    for (const field of ["username", "database"] as const) {
      assert.equal(
        loginSchema.safeParse({ ...input, [field]: value }).success,
        false,
      );
    }
    assert.equal(
      selectDatabaseSchema.safeParse({ database: value }).success,
      false,
    );
  }
});

for (const adapter of ["postgresql", "mysql"] as const) {
  test(`${adapter} connection endpoints reject NUL before handlers or drivers run`, async (context) => {
    const input = login(adapter);
    const current: Session = {
      client: {
        connect: async () => {},
        end: async () => {},
        on: () => {},
        query: async () => ({ rows: [] }),
      },
      connection: { ...fixture.connection, adapter },
      login: input,
      expiresAt: Date.now() + 60000,
      busy: false,
    };
    context.mock.method(Sessions.prototype, "get", () => current);
    const postgresConnect = context.mock.method(
      Client.prototype,
      "connect",
      async () => {
        throw new Error("Unexpected PostgreSQL connection");
      },
    );
    const mysqlConnect = context.mock.method(
      MysqlClient.prototype,
      "connect",
      async () => {
        throw new Error("Unexpected MySQL connection");
      },
    );
    const app = await createApp({ publicDirectory: "/nonexistent" });
    context.after(() => app.close());
    let handlerCalls = 0;
    app.addHook("preHandler", (_request, _reply, done) => {
      handlerCalls++;
      done();
    });
    for (const value of invalidIdentifiers) {
      const requests = [
        { url: "/api/login", payload: { ...input, username: value } },
        { url: "/api/login", payload: { ...input, database: value } },
        { url: "/api/database", payload: { database: value } },
        { url: "/api/compare", payload: { database: value } },
      ];
      for (const request of requests) {
        const response = await app.inject({
          method: "POST",
          ...request,
          headers,
          cookies: { database_graph_session: "existing" },
        });
        assert.equal(response.statusCode, 400, request.url);
        assert.deepEqual(response.json(), {
          message: "Check the submitted connection fields.",
        });
      }
    }
    assert.equal(handlerCalls, 0);
    assert.equal(postgresConnect.mock.callCount(), 0);
    assert.equal(mysqlConnect.mock.callCount(), 0);
    assert.equal(current.busy, false);
    assert.equal(current.login, input);
  });
}
