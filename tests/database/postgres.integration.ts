import { verifySql } from "./sql-integration.js";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { Client } from "pg";
import { createApp } from "../../server/app.js";
import {
  readConnection,
  readGraph,
} from "../../server/database/postgresql/catalog.js";
import {
  databasesSchema,
  connectionSchema,
} from "../../shared/contracts/connection.js";
import { graphSchema } from "../../shared/contracts/graph.js";
const rawUrl = process.env["DATABASE_GRAPH_TEST_URL"];
if (!rawUrl)
  throw new Error(
    "Set DATABASE_GRAPH_TEST_URL to the disposable database_graph_test database.",
  );
const url = new URL(rawUrl);
if (url.pathname !== "/database_graph_test")
  throw new Error("Integration tests only run against database_graph_test.");
const headers = { "x-database-graph-request": "1" };
test("real PostgreSQL catalog, role visibility, auth, refresh and session isolation", async () => {
  const readerCredential = randomUUID();
  const admin = new Client({ connectionString: rawUrl });
  await admin.connect();
  const app = await createApp({ publicDirectory: "/nonexistent" });
  try {
    await admin.query(`CREATE SCHEMA graph_fixture; CREATE SCHEMA graph_hidden;
 CREATE ROLE graph_reader LOGIN PASSWORD '${readerCredential}';
 GRANT USAGE ON SCHEMA graph_fixture TO graph_reader;
 CREATE TABLE graph_fixture.accounts (tenant_id integer, id integer, name text NOT NULL DEFAULT 'untitled' UNIQUE CHECK (length(name)>0), PRIMARY KEY (tenant_id,id));
 COMMENT ON TABLE graph_fixture.accounts IS 'Customer accounts'; COMMENT ON COLUMN graph_fixture.accounts.name IS 'Display name';
 CREATE TABLE graph_hidden.accounts (id integer PRIMARY KEY);
 CREATE TABLE graph_fixture.orders (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, tenant_id integer, account_id integer, hidden_id integer REFERENCES graph_hidden.accounts(id), period int4range, EXCLUDE USING gist(period WITH &&) DEFERRABLE INITIALLY DEFERRED, parent_id bigint REFERENCES graph_fixture.orders(id), FOREIGN KEY(tenant_id,account_id) REFERENCES graph_fixture.accounts(tenant_id,id) ON DELETE CASCADE);
 CREATE TABLE graph_fixture."odd.table" ("column with spaces" integer PRIMARY KEY);
 CREATE VIEW graph_fixture.account_names AS SELECT name FROM graph_fixture.accounts;
 CREATE MATERIALIZED VIEW graph_fixture.account_counts AS SELECT count(*) FROM graph_fixture.accounts;
 CREATE INDEX orders_account_partial ON graph_fixture.orders (account_id DESC) WHERE account_id IS NOT NULL;
 GRANT SELECT ON ALL TABLES IN SCHEMA graph_fixture TO graph_reader;
 CREATE ROLE graph_group NOLOGIN; CREATE ROLE graph_parent NOLOGIN; CREATE ROLE graph_noinherit NOINHERIT;
 GRANT graph_parent TO graph_group; GRANT graph_group TO graph_reader WITH ADMIN OPTION; GRANT graph_group TO graph_noinherit;
 GRANT DELETE ON graph_fixture.accounts TO graph_parent;
 GRANT UPDATE(name) ON graph_fixture.accounts TO graph_group WITH GRANT OPTION;
 GRANT REFERENCES ON graph_fixture.orders TO PUBLIC;
 INSERT INTO graph_fixture.accounts(tenant_id,id,name) VALUES(1,1,'private');
 ALTER TABLE graph_fixture.accounts ENABLE ROW LEVEL SECURITY;
 ALTER TABLE graph_fixture.accounts FORCE ROW LEVEL SECURITY;
 CREATE POLICY account_read ON graph_fixture.accounts FOR SELECT TO graph_reader USING (tenant_id=2);
 CREATE TYPE graph_fixture.status AS ENUM ('open','closed');
 CREATE DOMAIN graph_fixture.positive AS integer CHECK(VALUE>0);
 CREATE SEQUENCE graph_fixture.counter;
 GRANT USAGE ON SEQUENCE graph_fixture.counter TO graph_reader;
 CREATE FUNCTION graph_fixture.double_value(integer) RETURNS integer LANGUAGE SQL IMMUTABLE AS 'SELECT $1*2';
 CREATE FUNCTION graph_fixture.audit() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RETURN NEW; END';
 CREATE TRIGGER account_audit BEFORE INSERT ON graph_fixture.accounts FOR EACH ROW EXECUTE FUNCTION graph_fixture.audit();
 CREATE TABLE graph_fixture.events(id integer) PARTITION BY RANGE(id);
 CREATE TABLE graph_fixture.events_first PARTITION OF graph_fixture.events FOR VALUES FROM(0) TO(10);
 GRANT SELECT ON graph_fixture.events,graph_fixture.events_first TO graph_reader;`);
    const login = {
      adapter: "postgresql" as const,
      host: url.hostname,
      port: Number(url.port || 5432),
      database: "database_graph_test",
      username: "graph_reader",
      password: readerCredential,
      tls: "disable",
    };
    const probe = new Client({
      host: login.host,
      port: login.port,
      database: login.database,
      user: login.username,
      password: login.password,
      options: "-c default_transaction_read_only=on",
    });
    await probe.connect();
    try {
      const connection = await readConnection(probe, {
        ...login,
        tls: "disable",
      });
      await readGraph(probe, connection);
      assert.equal(
        (
          await probe.query(
            "SELECT count(*)::int AS count FROM graph_fixture.accounts",
          )
        ).rows[0]?.count,
        0,
      );
    } finally {
      await probe.end();
    }
    const response = await app.inject({
      method: "POST",
      url: "/api/login",
      headers,
      payload: login,
    });
    assert.equal(response.statusCode, 200, response.body);
    connectionSchema.parse(response.json());
    assert.ok(!response.body.includes("disposable-reader"));
    const setCookie = response.headers["set-cookie"];
    assert.equal(typeof setCookie, "string");
    if (typeof setCookie !== "string") throw new Error("Missing cookie");
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Strict/);
    const cookie = setCookie.split(";")[0];
    if (!cookie) throw new Error("Empty cookie");
    const authenticated = { cookie };
    const graph = graphSchema.parse(
      (await app.inject({ url: "/api/schema", headers: authenticated })).json(),
    );
    for (const kind of [
      "sequence",
      "enum",
      "domain",
      "function",
      "trigger",
      "partition",
      "policy",
    ])
      assert.ok(
        graph.objects.some((object) => object.kind === kind),
        kind,
      );
    const view = graph.tables.find((table) => table.name === "account_names");
    const accounts = graph.tables.find(
      (table) => table.name === "accounts" && table.schema === "graph_fixture",
    );
    assert.ok(view && accounts);
    const rows = await app.inject({
      method: "POST",
      url: "/api/data",
      headers: { ...headers, ...authenticated },
      payload: {
        tableId: accounts.id,
        columns: ["id", "name"],
        filters: [],
        sort: [],
        limit: 25,
        offset: 0,
      },
    });
    assert.equal(rows.statusCode, 200, rows.body);
    assert.deepEqual(
      rows.json().rows,
      [],
      "Row policies apply to the Data endpoint",
    );
    await admin.query('INSERT INTO graph_fixture."odd.table" VALUES(5),(2)');
    const odd = graph.tables.find((table) => table.name === "odd.table");
    assert.ok(odd);
    const selectedRows = await app.inject({
      method: "POST",
      url: "/api/data",
      headers: { ...headers, ...authenticated },
      payload: {
        tableId: odd.id,
        columns: ["column with spaces"],
        filters: [
          { column: "column with spaces", operator: "greaterThan", value: "1" },
        ],
        sort: [{ column: "column with spaces", direction: "desc" }],
        limit: 1,
        offset: 0,
      },
    });
    assert.equal(selectedRows.statusCode, 200, selectedRows.body);
    assert.deepEqual(selectedRows.json().rows, [["5"]]);
    assert.equal(selectedRows.json().hasMore, true);

    assert.ok(
      graph.dependencies.some(
        (edge) =>
          edge.source === "relation:" + view.id &&
          edge.target === "relation:" + accounts.id,
      ),
    );
    assert.ok(
      graph.health.relations.some(
        (item) => item.tableId === accounts.id && item.sizeBytes !== null,
      ),
    );
    assert.ok(!JSON.stringify(graph).includes("disposable-reader"));
    const reader = graph.access.roles.find(
      (role) => role.name === "graph_reader",
    );
    const group = graph.access.roles.find(
      (role) => role.name === "graph_group",
    );
    const parent = graph.access.roles.find(
      (role) => role.name === "graph_parent",
    );
    const noinherit = graph.access.roles.find(
      (role) => role.name === "graph_noinherit",
    );
    assert.ok(reader?.canLogin);
    assert.equal(group?.canLogin, false);
    assert.ok(reader.usableRoleIds.includes(group?.id ?? "missing"));
    assert.ok(reader.usableRoleIds.includes(parent?.id ?? "missing"));
    assert.ok(!noinherit?.usableRoleIds.includes(group?.id ?? "missing"));
    assert.equal(graph.access.effectiveRoleId, reader.id);
    assert.ok(
      graph.access.memberships.some(
        (item) =>
          item.memberId === reader.id &&
          item.roleId === group?.id &&
          item.adminOption &&
          item.inheritOption === true,
      ),
    );
    assert.ok(
      graph.access.grants.some(
        (grant) =>
          grant.granteeId === group?.id &&
          grant.privilege === "UPDATE" &&
          grant.grantable &&
          graph.access.objects.find((object) => object.id === grant.objectId)
            ?.column === "name",
      ),
    );
    assert.ok(
      graph.access.grants.some(
        (grant) => grant.granteeId === null && grant.privilege === "REFERENCES",
      ),
    );
    assert.ok(!JSON.stringify(graph.access).includes("disposable-reader"));
    assert.ok(
      graph.access.objects.every(
        (object) =>
          !object.schema ||
          object.schema === "graph_fixture" ||
          object.schema === "public",
      ),
    );
    const accountsAccess = graph.access.objects.find(
      (object) => object.kind === "table" && object.name === "accounts",
    );
    assert.equal(accountsAccess?.rowSecurityEnabled, true);
    assert.equal(accountsAccess?.rowSecurityForced, true);
    assert.ok(
      graph.access.effectivePrivileges
        .find((item) => item.objectId === accountsAccess?.id)
        ?.privileges.includes("SELECT"),
    );
    assert.ok(
      graph.access.effectivePrivileges
        .find((item) => item.objectId === accountsAccess?.id)
        ?.privileges.includes("DELETE"),
    );
    assert.equal(graph.tables.length, 7);
    assert.ok(graph.tables.every((t) => t.schema === "graph_fixture"));
    const account = graph.tables.find((t) => t.name === "accounts");
    assert.equal(account?.comment, "Customer accounts");
    assert.equal(
      account?.columns.find((c) => c.name === "name")?.comment,
      "Display name",
    );
    assert.equal(graph.provider.engine, "postgresql");
    assert.equal(graph.provider.readOnly, true);
    assert.deepEqual(graph.provider.capabilities.constraints, [
      "primary key",
      "foreign key",
      "unique",
      "check",
      "exclusion",
    ]);
    assert.ok(
      account?.indexes.some(
        (i) =>
          i.primary &&
          i.method === "btree" &&
          i.columns.join(",") === "tenant_id,id",
      ),
    );
    assert.deepEqual(
      new Set(account?.constraints.map((c) => c.kind)),
      new Set(["primary key", "unique", "check"]),
    );
    const orders = graph.tables.find((t) => t.name === "orders");
    assert.ok(
      orders?.constraints.some(
        (c) => c.kind === "exclusion" && c.deferrable && c.initiallyDeferred,
      ),
    );
    const foreignConstraint = orders?.constraints.find(
      (c) => c.kind === "foreign key" && c.columns.length === 2,
    );
    assert.deepEqual(foreignConstraint?.columns, ["tenant_id", "account_id"]);
    assert.ok(
      !orders?.constraints.some((c) => c.columns.includes("hidden_id")),
    );
    const partial = orders?.indexes.find(
      (i) => i.name === "orders_account_partial",
    );
    assert.match(partial?.predicate ?? "", /account_id IS NOT NULL/);
    assert.deepEqual(partial?.columns, ["account_id"]);
    assert.match(partial?.definition ?? "", /account_id DESC/);
    assert.equal(graph.tables.find((t) => t.kind === "view")?.definition, null);
    const ownerConnection = await readConnection(admin, {
      ...login,
      tls: "disable",
    });
    const ownerGraph = await readGraph(admin, ownerConnection);
    assert.match(
      ownerGraph.tables.find((t) => t.kind === "view")?.definition ?? "",
      /SELECT.*name/s,
    );
    assert.match(
      ownerGraph.tables.find((t) => t.kind === "materialized view")
        ?.definition ?? "",
      /count/,
    );
    assert.ok(graph.tables.some((t) => t.kind === "view"));
    assert.ok(graph.tables.some((t) => t.kind === "materialized view"));
    assert.ok(graph.tables.some((t) => t.name === "odd.table"));
    const composite = graph.foreignKeys.find(
      (f) => f.sourceColumns.length === 2,
    );
    assert.deepEqual(composite?.sourceColumns, ["tenant_id", "account_id"]);
    assert.deepEqual(composite?.targetColumns, ["tenant_id", "id"]);
    assert.equal(composite?.onDelete, "CASCADE");
    assert.ok(graph.foreignKeys.some((f) => f.source === f.target));
    assert.equal((await app.inject({ url: "/api/schema" })).statusCode, 401);
    await admin.query(
      "CREATE TABLE graph_fixture.new_table (id integer); GRANT SELECT ON graph_fixture.new_table TO graph_reader",
    );
    const refreshed = graphSchema.parse(
      (await app.inject({ url: "/api/schema", headers: authenticated })).json(),
    );
    assert.equal(refreshed.tables.length, 8);
    const wrong = await app.inject({
      method: "POST",
      url: "/api/login",
      headers,
      payload: { ...login, password: "wrong" },
    });
    assert.equal(wrong.statusCode, 401);
    assert.ok(!wrong.body.includes("wrong"));
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/api/logout",
          headers: { ...headers, ...authenticated },
          payload: {},
        })
      ).statusCode,
      204,
    );
    assert.equal(
      (await app.inject({ url: "/api/schema", headers: authenticated }))
        .statusCode,
      401,
    );
    const readonly = new Client({
      connectionString: rawUrl,
      options: "-c default_transaction_read_only=on",
    });
    await readonly.connect();
    try {
      await assert.rejects(
        readonly.query("CREATE TABLE public.must_never_exist (id integer)"),
        /read-only transaction/,
      );
    } finally {
      await readonly.end();
    }
  } finally {
    await app.close();
    await admin.query(
      "DROP SCHEMA IF EXISTS graph_fixture CASCADE; DROP SCHEMA IF EXISTS graph_hidden CASCADE; DROP ROLE IF EXISTS graph_reader; DROP ROLE IF EXISTS graph_noinherit; DROP ROLE IF EXISTS graph_group; DROP ROLE IF EXISTS graph_parent",
    );
    await admin.end();
  }
});

test("database picker reports visible counts, switches atomically, and preserves a failed selection", async () => {
  const admin = new Client({ connectionString: rawUrl });
  await admin.connect();
  const app = await createApp({ publicDirectory: "/nonexistent" });
  const siblingUrl = new URL(url);
  siblingUrl.pathname = "/database_graph_picker_test";
  let sibling: Client | undefined;
  try {
    await admin.query("CREATE DATABASE database_graph_picker_test");
    sibling = new Client({ connectionString: siblingUrl.toString() });
    await sibling.connect();
    await sibling.query(
      "CREATE TABLE public.picker_table(id integer PRIMARY KEY); CREATE SCHEMA test_archive; CREATE TABLE test_archive.retained(id integer); CREATE TABLE public.alembic_version_test(version_num text)",
    );
    const login = {
      adapter: "postgresql" as const,
      host: url.hostname,
      port: Number(url.port || 5432),
      database: "database_graph_test",
      username: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      tls: "disable",
    };
    const signedIn = await app.inject({
      method: "POST",
      url: "/api/login",
      headers,
      payload: login,
    });
    assert.equal(signedIn.statusCode, 200);
    const originalCookie =
      String(signedIn.headers["set-cookie"]).split(";")[0] ?? "";
    const authenticated = { ...headers, cookie: originalCookie };
    const compared = await app.inject({
      method: "POST",
      url: "/api/compare",
      headers: authenticated,
      payload: { database: "database_graph_picker_test" },
    });
    assert.equal(compared.statusCode, 200, compared.body);
    assert.equal(
      graphSchema.parse(compared.json()).connection.database,
      "database_graph_picker_test",
    );
    assert.equal(compared.headers["set-cookie"], undefined);
    assert.equal(
      graphSchema.parse(
        (
          await app.inject({ url: "/api/schema", headers: authenticated })
        ).json(),
      ).connection.database,
      "database_graph_test",
    );
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/api/compare",
          headers,
          payload: { database: "database_graph_picker_test" },
        })
      ).statusCode,
      401,
    );
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/api/compare",
          headers: authenticated,
          payload: { database: "database_graph_picker_test", extra: true },
        })
      ).statusCode,
      400,
    );
    const listed = databasesSchema.parse(
      (
        await app.inject({ url: "/api/databases", headers: authenticated })
      ).json(),
    );
    const entry = listed.find(
      (database) => database.name === "database_graph_picker_test",
    );
    assert.equal(entry?.tables, 1);
    assert.equal(entry.relations, 3);
    assert.equal(entry.available, true);
    const failed = await app.inject({
      method: "POST",
      url: "/api/database",
      headers: authenticated,
      payload: { database: "database_graph_missing_test" },
    });
    assert.equal(failed.statusCode, 422);
    assert.equal(
      graphSchema.parse(
        (
          await app.inject({ url: "/api/schema", headers: authenticated })
        ).json(),
      ).connection.database,
      "database_graph_test",
    );
    const switched = await app.inject({
      method: "POST",
      url: "/api/database",
      headers: authenticated,
      payload: { database: "database_graph_picker_test" },
    });
    assert.equal(switched.statusCode, 200);
    const graph = graphSchema.parse(switched.json());
    assert.equal(graph.connection.database, "database_graph_picker_test");
    assert.ok(graph.tables.some((table) => table.name === "picker_table"));
    assert.equal(
      (await app.inject({ url: "/api/schema", headers: authenticated }))
        .statusCode,
      401,
    );
    const newCookie =
      String(switched.headers["set-cookie"]).split(";")[0] ?? "";
    assert.equal(
      (await app.inject({ url: "/api/schema", headers: { cookie: newCookie } }))
        .statusCode,
      200,
    );
    assert.ok(!JSON.stringify(listed).includes(login.password));
  } finally {
    await app.close();
    await sibling?.end();
    await admin.query(
      "DROP DATABASE IF EXISTS database_graph_picker_test WITH (FORCE)",
    );
    await admin.end();
  }
});

test("read-only SQL console: real postgresql HTTP queries and errors", async () => {
  await verifySql(rawUrl, "postgresql", false);
});
