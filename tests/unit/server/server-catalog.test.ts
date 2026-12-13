import assert from "node:assert/strict";
import { test } from "node:test";
import { Client } from "pg";
import { ZodError } from "zod";
import { readAccess } from "../../../server/database/postgresql/access.js";
import { readGraph } from "../../../server/database/postgresql/catalog.js";
import { mysqlAdapter } from "../../../server/database/mysql/catalog.js";
import {
  readMysqlAccess,
  parseGrantee,
} from "../../../server/database/mysql/access.js";
import { readDatabases } from "../../../server/database/databases.js";
import type { DatabaseClient } from "../../../server/database/client.js";
import { fixture, table } from "../../support/fixtures.js";
function client(query: DatabaseClient["query"]): DatabaseClient {
  return { connect: async () => {}, end: async () => {}, on: () => {}, query };
}

test("database discovery rejects malformed startup metadata before opening a probe", async (context) => {
  const connect = context.mock.method(
    Client.prototype,
    "connect",
    async () => {},
  );
  const query = context.mock.method(Client.prototype, "query", async () => ({
    rows: [],
  }));
  await assert.rejects(
    readDatabases({
      client: client(async () => ({
        rows: [{ name: "invalid\u0000metadata", owner: "reader" }],
      })),
      connection: fixture.connection,
      login: { ...fixture.connection, password: "test" },
      busy: false,
      expiresAt: 0,
    }),
    (error: unknown) =>
      error instanceof ZodError &&
      error.issues.some((issue) => issue.path[0] === "database"),
  );
  assert.equal(connect.mock.callCount(), 0);
  assert.equal(query.mock.callCount(), 0);
});

test("catalog failures preserve their original error even when rollback fails", async () => {
  for (const read of [readGraph, mysqlAdapter.readGraph.bind(mysqlAdapter)]) {
    const calls: string[] = [];
    const failure = new Error("catalog permission lost");
    await assert.rejects(
      read(
        client(async (sql) => {
          calls.push(sql);
          if (calls.length > 1) throw failure;
          return { rows: [] };
        }),
        fixture.connection,
      ),
      (error) => error === failure,
    );
    assert.equal(calls.at(-1), "ROLLBACK");
  }
});

test("PostgreSQL access normalization treats missing per-object grants as no explicit grants", async () => {
  let index = 0;
  const result = await readAccess(
    client(async () => ({
      rows:
        [
          [],
          [],
          [
            {
              id: "schema:public",
              kind: "schema",
              name: "public",
              schema: "public",
              tableId: null,
              column: null,
              ownerRoleId: "reader",
              rowSecurityEnabled: null,
              rowSecurityForced: null,
              effective: [],
            },
          ],
          [{ id: "reader" }],
        ][index++] ?? [],
    })),
    [],
  );
  assert.deepEqual(result.grants, []);
  assert.equal(result.objects[0]?.name, "public");
});

test("database probes report unavailable databases and close all successful and failed probes", async (context) => {
  let ended = 0;
  context.mock.method(Client.prototype, "connect", async () => {});
  context.mock.method(Client.prototype, "end", async () => {
    ended++;
    throw new Error("closed");
  });
  context.mock.method(Client.prototype, "query", async () => {
    throw new Error("database not accessible");
  });
  const choices = await readDatabases({
    client: client(async () => ({
      rows: [
        { name: "example", owner: "reader" },
        { name: "other", owner: "owner" },
        { name: "third", owner: "reader" },
        { name: "fourth", owner: "owner" },
      ],
    })),
    connection: { ...fixture.connection, database: "example" },
    login: { ...fixture.connection, password: "test" },
    busy: false,
    expiresAt: 0,
  });
  assert.equal(choices.length, 4);
  assert.equal(ended, 4);
  assert.equal(choices[0]?.current, true);
  assert.equal(choices[1]?.current, false);
  assert.ok(
    choices.every(
      (choice) =>
        !choice.available &&
        choice.tables === null &&
        choice.schemas === null &&
        choice.relations === null,
    ),
  );
});

function mysqlAccessQuery(sql: string) {
  if (sql.includes("CURRENT_USER")) return [{ account: "reader@localhost" }];
  if (sql.includes("@@global"))
    return [{ activateAll: false, partialRevokes: false }];
  return [];
}

test("MySQL catalog normalization preserves engine values, unknown sizes and visible endpoint boundaries", async () => {
  const callable = () => "catalog";
  const values: unknown[] = [
    { nested: true },
    42,
    10n,
    false,
    Symbol("catalog"),
    callable,
    undefined,
  ];
  const result = await mysqlAdapter.readGraph(
    client(async (sql) => {
      if (sql.includes("TABLE_TYPE kind"))
        return {
          rows: [
            {
              name: "records",
              kind: "BASE TABLE",
              dataBytes: null,
              indexBytes: null,
              estimatedRows: -1,
            },
            {
              name: "known",
              kind: "BASE TABLE",
              dataBytes: "10",
              indexBytes: undefined,
              estimatedRows: "not-a-number",
            },
          ],
        };
      if (sql.includes("COLUMN_TYPE dataType"))
        return {
          rows: values.map((value, index) => ({
            tableName: "records",
            name: "c" + index,
            dataType: "text",
            nullable: "YES",
            keyType: "",
            defaultValue: value,
            generated: "",
          })),
        };
      if (sql.includes("INDEX_NAME name"))
        return {
          rows: [
            {
              tableName: "records",
              name: "expression",
              columnName: null,
              nonUnique: null,
              method: "BTREE",
              collation: "D",
            },
          ],
        };
      if (sql.includes("CONSTRAINT_TYPE kind"))
        return {
          rows: [
            {
              tableName: "records",
              name: "hidden_schema",
              kind: "FOREIGN KEY",
              targetSchema: "other",
              targetTable: "known",
              columnName: "c0",
            },
            {
              tableName: "records",
              name: "hidden_table",
              kind: "FOREIGN KEY",
              targetSchema: "example",
              targetTable: "hidden",
              columnName: "c0",
            },
            { tableName: "records", name: "check_missing_text", kind: "CHECK" },
          ],
        };
      if (sql.includes("ROUTINE_TYPE kind"))
        return {
          rows: [
            {
              kind: "PROCEDURE",
              name: "empty_body",
              definition: null,
              returnsType: null,
              securityType: "INVOKER",
            },
          ],
        };
      if (sql.includes("TRIGGER_NAME name"))
        return {
          rows: [
            {
              name: "empty_trigger",
              tableName: "records",
              definition: null,
              timing: "BEFORE",
              event: "INSERT",
            },
            { name: "hidden", tableName: "hidden" },
          ],
        };
      return { rows: mysqlAccessQuery(sql) };
    }),
    {
      ...fixture.connection,
      database: "example",
      adapter: "mysql",
      serverVersion: "8.4",
    },
  );
  assert.deepEqual(
    result.tables[0]?.columns.map((column) => column.defaultValue),
    [
      '{"nested":true}',
      "42",
      "10",
      "false",
      "Symbol(catalog)",
      Function.prototype.toString.call(callable),
      "",
    ],
  );
  assert.equal(result.tables[0]?.indexes[0]?.columns[0], "Expression");
  assert.equal(result.tables[0]?.constraints.length, 1);
  assert.deepEqual(result.foreignKeys, []);
  assert.equal(result.health.relations[0]?.sizeBytes, null);
  assert.equal(result.health.relations[1]?.sizeBytes, 10);
  assert.equal(result.health.relations[1]?.estimatedRows, null);
  assert.equal(result.objects.length, 2);
  assert.ok(result.objects.every((object) => object.definition === null));
});

test("MySQL access normalization retains schema patterns, visible columns and literal partial revokes", async () => {
  const records = table("records", "records", "demo_test");
  const grants = [
    { scope: "schema", schemaName: "demo_%", privilege: "SELECT" },
    { scope: "schema", schemaName: "other", privilege: "SELECT" },
    {
      scope: "table",
      schemaName: "demo_test",
      tableName: "records",
      privilege: "UPDATE",
    },
    {
      scope: "table",
      schemaName: "demo_test",
      tableName: "hidden",
      privilege: "UPDATE",
    },
    {
      scope: "column",
      schemaName: "demo_test",
      tableName: "records",
      columnName: "missing",
      privilege: "SELECT",
    },
    {
      scope: "column",
      schemaName: "demo_test",
      tableName: "records",
      columnName: "id",
      privilege: "SELECT",
    },
    {
      scope: "column",
      schemaName: "demo_test",
      tableName: "records",
      columnName: "id",
      privilege: "UPDATE",
    },
  ].map((row) => ({
    ...row,
    grantee: "'reader'@'localhost'",
    grantable: "YES",
  }));
  const result = await readMysqlAccess(
    client(async (sql) => ({
      rows: sql.includes("USER_PRIVILEGES") ? grants : mysqlAccessQuery(sql),
    })),
    [records],
    "demo_test",
    false,
    "8.4",
  );
  assert.equal(result.grants.length, 4);
  assert.equal(result.grants[0]?.scopePattern, "demo_%");
  assert.equal(
    result.objects.filter((object) => object.kind === "column").length,
    1,
  );
  assert.deepEqual(parseGrantee("reader@localhost"), ["reader", "localhost"]);
});

test("optional privilege catalogs distinguish denied access from unexpected driver failures", async () => {
  const denied = Object.assign(new Error("denied"), {
    code: "ER_TABLEACCESS_DENIED_ERROR",
  });
  const partial = await readMysqlAccess(
    client(async (sql) => {
      if (sql.includes("FROM mysql.")) throw denied;
      if (sql.includes("APPLICABLE_ROLES")) return { rows: [] };
      return { rows: mysqlAccessQuery(sql) };
    }),
    [],
    "example",
    false,
    "8.4",
  );
  assert.equal(partial.mysqlAnalysis?.grantsComplete, false);
  assert.equal(partial.mysqlAnalysis?.membershipsComplete, false);
  assert.equal(partial.mysqlAnalysis?.defaultsComplete, false);
  const failure = new Error("network lost");
  await assert.rejects(
    readMysqlAccess(
      client(async (sql) => {
        if (sql.includes("FROM mysql.user")) throw failure;
        return { rows: mysqlAccessQuery(sql) };
      }),
      [],
      "example",
      false,
      "8.4",
    ),
    (error) => error === failure,
  );
});

test("MySQL access catalogs reject missing account metadata and handle absent global settings", async () => {
  await assert.rejects(
    readMysqlAccess(
      client(async () => ({ rows: [] })),
      [],
      "example",
      false,
      "8.4",
    ),
    /expected string/,
  );
  const result = await readMysqlAccess(
    client(async (sql) => ({
      rows: sql.includes("@@global") ? [] : mysqlAccessQuery(sql),
    })),
    [],
    "example",
    false,
    "8.4",
  );
  assert.equal(result.mysqlAnalysis?.activateAllOnLogin, false);
  assert.equal(result.mysqlAnalysis?.restrictionsComplete, true);
  const restricted = await readMysqlAccess(
    client(async (sql) => {
      if (sql.includes("@@global")) return { rows: [{ partialRevokes: true }] };
      if (sql.includes("User_attributes"))
        return {
          rows: [{ user: "reader", host: "localhost", restrictions: null }],
        };
      return { rows: mysqlAccessQuery(sql) };
    }),
    [],
    "example",
    false,
    "8.4",
  );
  assert.deepEqual(restricted.mysqlAnalysis?.restrictions, []);
});

test("MySQL partial-revoke metadata accepts JSON text returned by drivers without JSON decoding", async () => {
  const result = await readMysqlAccess(
    client(async (sql) => {
      if (sql.includes("@@global")) return { rows: [{ partialRevokes: true }] };
      if (sql.includes("User_attributes"))
        return {
          rows: [
            {
              user: "reader",
              host: "localhost",
              restrictions: JSON.stringify([
                { Database: "example", Privileges: ["SELECT"] },
              ]),
            },
          ],
        };
      return { rows: mysqlAccessQuery(sql) };
    }),
    [],
    "example",
    false,
    "8.4",
  );
  assert.deepEqual(result.mysqlAnalysis?.restrictions, [
    {
      roleId: JSON.stringify(["reader", "localhost"]),
      database: "example",
      privileges: ["SELECT"],
    },
  ]);
});

test("MySQL applicable mandatory roles are registered as roles even without visible global role rows", async () => {
  const result = await readMysqlAccess(
    client(async (sql) => ({
      rows: sql.includes("information_schema.APPLICABLE_ROLES")
        ? [
            {
              user: "audit_reader",
              host: "%",
              mandatory: "YES",
              isDefault: "NO",
            },
          ]
        : mysqlAccessQuery(sql),
    })),
    [],
    "example",
    false,
    "8.4",
  );
  const roleId = JSON.stringify(["audit_reader", "%"]);
  assert.deepEqual(result.mysqlAnalysis?.mandatoryRoleIds, [roleId]);
  const role = result.roles.find((item) => item.id === roleId);
  assert.ok(role);
  assert.equal(role.name, "'audit_reader'@'%'");
  assert.equal(role.isRole, true);
});
