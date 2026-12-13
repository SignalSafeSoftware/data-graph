import { verifySql } from "./sql-integration.js";
import { analyzeMysqlPermission } from "../../shared/mysqlPermissionAnalysis.js";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { createConnection } from "mysql2/promise";
import { createApp } from "../../server/app.js";
import { databaseClient } from "../../server/database/connections.js";
import { mysqlAdapter } from "../../server/database/mysql/catalog.js";
import { graphSchema } from "../../shared/contracts/graph.js";
import {
  databasesSchema,
  loginSchema,
} from "../../shared/contracts/connection.js";
const raw = process.env["DATABASE_GRAPH_MYSQL_TEST_URL"];
if (!raw)
  throw new Error(
    "Set DATABASE_GRAPH_MYSQL_TEST_URL to a disposable database_graph_test database.",
  );
const url = new URL(raw);
if (url.pathname !== "/database_graph_test")
  throw new Error("Only database_graph_test is allowed.");
test("MySQL/MariaDB metadata, capability boundaries, authentication, comparison and read-only enforcement", async () => {
  const accessCredential = randomUUID();
  const revokedCredential = randomUUID();
  const app = await createApp({ publicDirectory: "/nonexistent" });
  const login = loginSchema.parse({
    adapter: "mysql",
    host: url.hostname,
    port: Number(url.port || 3306),
    database: "database_graph_test",
    username: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    tls:
      process.env["DATABASE_GRAPH_MYSQL_TEST_TLS"] === "true"
        ? "verify-full"
        : "disable",
  });
  const admin = await createConnection({
    host: login.host,
    port: login.port,
    user: login.username,
    password: login.password,
    database: "database_graph_test",
    ...(login.tls === "verify-full"
      ? { ssl: { rejectUnauthorized: true, verifyIdentity: true } }
      : {}),
  });
  const probe = databaseClient(login);
  try {
    const serverLogin = await app.inject({
      method: "POST",
      url: "/api/login",
      headers: { "x-database-graph-request": "1" },
      payload: { ...login, database: "" },
    });
    assert.equal(serverLogin.statusCode, 200);
    assert.equal(serverLogin.json().database, "");
    const statements = [
      "CREATE TABLE accounts(id integer PRIMARY KEY AUTO_INCREMENT,name varchar(80) NOT NULL UNIQUE,CONSTRAINT name_length CHECK(char_length(name)>0))",
      "CREATE TABLE orders(id integer PRIMARY KEY,account_id integer, total decimal(10,2),CONSTRAINT order_account FOREIGN KEY(account_id) REFERENCES accounts(id))",
      "CREATE VIEW account_names AS SELECT name FROM accounts",
      "CREATE INDEX orders_total ON orders(total)",
      "CREATE FUNCTION double_value(n integer) RETURNS integer DETERMINISTIC RETURN n*2",
      "CREATE PROCEDURE list_accounts() SELECT id FROM accounts",
      "CREATE TRIGGER account_name BEFORE INSERT ON accounts FOR EACH ROW SET NEW.name=TRIM(NEW.name)",
    ];
    await statements.reduce(async (previous, sql) => {
      await previous;
      await admin.query(sql);
    }, Promise.resolve());
    const [versions] = await admin.query("SELECT VERSION() AS version");
    const isMaria = JSON.stringify(versions).includes("MariaDB");
    const grants = [
      "CREATE ROLE graph_parent_role",
      "CREATE ROLE graph_reader_role",
      `CREATE USER 'graph_access'@'%' IDENTIFIED BY '${accessCredential}'`,
      "CREATE USER 'graph_access'@'localhost' IDENTIFIED BY 'different-disposable-password'",
      "CREATE USER 'graph_locked'@'%' IDENTIFIED BY 'locked-disposable-password' ACCOUNT LOCK",
      "GRANT SELECT ON database_graph_test.accounts TO graph_parent_role",
      "GRANT UPDATE(name) ON database_graph_test.accounts TO graph_reader_role WITH GRANT OPTION",
      "GRANT graph_parent_role TO graph_reader_role WITH ADMIN OPTION",
      "GRANT graph_reader_role TO 'graph_access'@'%' WITH ADMIN OPTION",
      "GRANT SELECT ON database_graph_test.orders TO 'graph_access'@'%'",
      isMaria
        ? "SET DEFAULT ROLE graph_reader_role FOR 'graph_access'@'%'"
        : "SET DEFAULT ROLE graph_reader_role TO 'graph_access'@'%'",
    ];
    await grants.reduce(async (previous, sql) => {
      await previous;
      await admin.query(sql);
    }, Promise.resolve());
    await admin.query(
      "CREATE USER 'graph_inactive'@'%' IDENTIFIED BY 'disposable-inactive'",
    );
    await admin.query("GRANT graph_reader_role TO 'graph_inactive'@'%'");
    if (!isMaria) {
      await admin.query("SET GLOBAL partial_revokes=ON");
      await admin.query(
        `CREATE USER 'graph_revoked'@'%' IDENTIFIED BY '${revokedCredential}'`,
      );
      await admin.query("GRANT SELECT ON *.* TO 'graph_revoked'@'%'");
      await admin.query(
        "REVOKE SELECT ON database_graph_test.* FROM 'graph_revoked'@'%'",
      );
      await admin.query(
        "GRANT SELECT ON database_graph_test.orders TO 'graph_revoked'@'%'",
      );
    }
    if (isMaria)
      await admin.query(
        "GRANT SELECT ON database_graph_test.account_names TO PUBLIC",
      );
    await probe.connect();
    const boundText = "quoted ' value \\ and ?";
    assert.deepEqual(
      (await probe.query("SELECT ? AS value", [boundText])).rows,
      [{ value: boundText }],
    );
    await probe.query("SET SESSION sql_mode = 'NO_BACKSLASH_ESCAPES'");
    assert.deepEqual(
      (await probe.query("SELECT ? AS value", [boundText])).rows,
      [{ value: boundText }],
    );
    await probe.query("SET SESSION sql_mode = DEFAULT");
    const connection = await mysqlAdapter.readConnection(probe, login);
    assert.equal(connection.username, login.username);
    const graph = await mysqlAdapter.readGraph(probe, connection);
    assert.equal(graph.tables.length, 3);
    assert.equal(graph.provider.capabilities.permissions, true);
    const role = graph.access.roles.find(
      (item) => item.isRole && item.name.includes("graph_reader_role"),
    );
    assert.ok(role);
    assert.equal(role.canLogin, false);
    assert.ok(
      graph.access.memberships.some(
        (item) => item.roleId === role.id && item.adminOption,
      ),
    );
    const accounts = graph.access.roles.filter((item) =>
      item.name.includes("graph_access"),
    );
    assert.equal(accounts.length, 2);
    assert.notEqual(accounts[0]?.id, accounts[1]?.id);
    const locked = graph.access.roles.find((item) =>
      item.name.includes("graph_locked"),
    );
    assert.equal(locked?.isRole, false);
    assert.equal(locked.accountLocked, true);
    assert.equal(locked.canLogin, false);
    assert.ok(
      graph.access.grants.some(
        (item) =>
          item.granteeId === role.id &&
          item.privilege === "UPDATE" &&
          item.grantable &&
          graph.access.objects.find((object) => object.id === item.objectId)
            ?.column === "name",
      ),
    );
    assert.equal(graph.access.effectivePrivilegesAuthoritative, false);
    if (isMaria) {
      const view = graph.access.objects.find(
        (item) => item.kind === "view" && item.name === "account_names",
      );
      assert.ok(view);
      const lockedUser = graph.access.roles.find((item) =>
        item.name.includes("graph_locked"),
      );
      assert.ok(lockedUser);
      const publicResult = analyzeMysqlPermission(
        graph.access,
        lockedUser.id,
        view.id,
        "SELECT",
        "none",
      );
      assert.equal(
        publicResult.status,
        "allowed",
        JSON.stringify(publicResult),
      );
      assert.ok(
        publicResult.reasons.some((reason) => reason.grant.granteeId === null),
      );
    }

    const activeUser = graph.access.roles.find((item) =>
      item.name.includes("'graph_access'@'%'"),
    );
    const inactiveUser = graph.access.roles.find((item) =>
      item.name.includes("'graph_inactive'@'%'"),
    );
    const accountObject = graph.access.objects.find(
      (item) => item.kind === "table" && item.name === "accounts",
    );
    assert.ok(activeUser && inactiveUser && accountObject);
    const inherited = analyzeMysqlPermission(
      graph.access,
      activeUser.id,
      accountObject.id,
      "SELECT",
      "defaults",
    );
    assert.equal(inherited.status, "allowed", JSON.stringify(inherited));
    assert.ok(
      inherited.reasons.some(
        (reason) => reason.path.length === 3 && reason.state === "active",
      ),
    );
    assert.equal(
      analyzeMysqlPermission(
        graph.access,
        activeUser.id,
        accountObject.id,
        "SELECT",
        "none",
      ).status,
      "not-granted",
    );
    assert.equal(
      analyzeMysqlPermission(
        graph.access,
        inactiveUser.id,
        accountObject.id,
        "SELECT",
        "defaults",
      ).status,
      "not-granted",
    );
    assert.equal(
      analyzeMysqlPermission(
        graph.access,
        inactiveUser.id,
        accountObject.id,
        "SELECT",
        "selected",
        [role.id],
      ).status,
      "allowed",
    );
    if (!isMaria) {
      const revoked = graph.access.roles.find((item) =>
        item.name.includes("'graph_revoked'@'%'"),
      );
      const ordersObject = graph.access.objects.find(
        (item) => item.kind === "table" && item.name === "orders",
      );
      assert.ok(revoked && ordersObject);
      assert.equal(
        analyzeMysqlPermission(
          graph.access,
          revoked.id,
          accountObject.id,
          "SELECT",
          "none",
        ).status,
        "not-granted",
      );
      assert.equal(
        analyzeMysqlPermission(
          graph.access,
          revoked.id,
          ordersObject.id,
          "SELECT",
          "none",
        ).status,
        "allowed",
      );
      const check = databaseClient({
        ...login,
        username: "graph_revoked",
        password: revokedCredential,
      });
      try {
        await check.connect();
        await assert.rejects(check.query("SELECT id FROM accounts WHERE 1=0"));
        await check.query("SELECT id FROM orders WHERE 1=0");
      } finally {
        await check.end();
      }
    }
    assert.ok(!JSON.stringify(graph).includes(accessCredential));
    const limitedLogin = {
      ...login,
      username: "graph_access",
      password: accessCredential,
    };
    const limited = databaseClient(limitedLogin);
    try {
      await limited.connect();
      const limitedConnection = await mysqlAdapter.readConnection(
        limited,
        limitedLogin,
      );
      const limitedGraph = await mysqlAdapter.readGraph(
        limited,
        limitedConnection,
      );
      assert.ok(
        limitedGraph.access.notes?.some((note) =>
          note.includes("Server-wide account details are unavailable"),
        ),
      );
      assert.ok(
        !limitedGraph.access.roles.some((item) =>
          item.name.includes("graph_locked"),
        ),
      );
      const current = limitedGraph.access.roles.find(
        (item) => item.id === limitedGraph.access.effectiveRoleId,
      );
      assert.ok(current);
      assert.ok(current.name.includes("'graph_access'@'%'"));
      assert.ok(
        limitedGraph.access.roles.some(
          (item) => item.isRole && item.name.includes("graph_reader_role"),
        ),
      );
      assert.ok(current.usableRoleIds.length > 1);
      const limitedObject = limitedGraph.access.objects.find(
        (item) => item.kind === "table" && item.name === "accounts",
      );
      assert.ok(limitedObject);
      const limitedResult = analyzeMysqlPermission(
        limitedGraph.access,
        current.id,
        limitedObject.id,
        "SELECT",
      );
      assert.ok(
        limitedResult.status === "allowed" ||
          limitedResult.status === "unknown",
        JSON.stringify(limitedResult),
      );
      assert.equal(limitedGraph.access.mysqlAnalysis?.grantsComplete, false);
      await limited.query("SELECT id FROM accounts WHERE 1=0");
      assert.ok(limitedGraph.access.memberships.length > 0);
      await assert.rejects(
        limited.query("INSERT INTO accounts(name) VALUES('forbidden')"),
      );
      assert.ok(
        !JSON.stringify(limitedGraph).includes("authentication_string"),
      );
    } finally {
      await limited.end();
    }
    assert.equal(graph.foreignKeys.length, 1);
    assert.deepEqual(
      new Set(graph.objects.map((object) => object.kind)),
      new Set(["function", "procedure", "trigger"]),
    );
    const orders = graph.tables.find((table) => table.name === "orders");
    assert.ok(orders?.indexes.some((index) => index.name === "orders_total"));
    assert.ok(
      orders?.constraints.some(
        (constraint) => constraint.kind === "foreign key",
      ),
    );
    assert.ok(
      graph.tables
        .find((table) => table.name === "accounts")
        ?.constraints.some((constraint) => constraint.kind === "check"),
    );
    assert.ok(
      graph.tables.find((table) => table.name === "account_names")?.definition,
    );
    assert.ok(graph.health.relations.every((item) => item.sizeBytes !== null));
    await assert.rejects(
      probe.query("INSERT INTO accounts(name) VALUES('forbidden')"),
    );
    const headers = { "x-database-graph-request": "1" };
    const signed = await app.inject({
      method: "POST",
      url: "/api/login",
      headers,
      payload: login,
    });
    assert.equal(signed.statusCode, 200, signed.body);
    const cookie = String(signed.headers["set-cookie"]).split(";")[0] ?? "";
    const auth = { ...headers, cookie };
    const fetched = await app.inject({ url: "/api/schema", headers: auth });
    assert.equal(fetched.statusCode, 200, fetched.body);
    graphSchema.parse(fetched.json());

    await admin.query(
      "INSERT INTO accounts(name) VALUES('row-alpha'),('row-beta')",
    );
    const dataTable = graph.tables.find((table) => table.name === "accounts");
    assert.ok(dataTable);
    const rows = await app.inject({
      method: "POST",
      url: "/api/data",
      headers: auth,
      payload: {
        tableId: dataTable.id,
        columns: ["name"],
        filters: [{ column: "name", operator: "startsWith", value: "row-" }],
        sort: [{ column: "name", direction: "desc" }],
        limit: 1,
        offset: 0,
      },
    });
    assert.equal(rows.statusCode, 200, rows.body);
    assert.deepEqual(rows.json().rows, [["row-beta"]]);
    assert.equal(rows.json().hasMore, true);
    const choices = databasesSchema.parse(
      (await app.inject({ url: "/api/databases", headers: auth })).json(),
    );
    assert.equal(
      choices.find((item) => item.name === "database_graph_test")?.tables,
      3,
    );
    const compared = await app.inject({
      method: "POST",
      url: "/api/compare",
      headers: auth,
      payload: { database: "database_graph_test" },
    });
    assert.equal(compared.statusCode, 200, compared.body);
    assert.equal(compared.headers["set-cookie"], undefined);
    const failed = await app.inject({
      method: "POST",
      url: "/api/database",
      headers: auth,
      payload: { database: "missing_graph_test" },
    });
    assert.equal(failed.statusCode, 422);
    assert.equal(
      (await app.inject({ url: "/api/schema", headers: auth })).statusCode,
      200,
    );
  } finally {
    await probe.end();
    await app.close();
    await admin.end();
  }
});

test("read-only SQL console: real mysql HTTP queries and errors", async () => {
  await verifySql(
    raw,
    "mysql",
    process.env["DATABASE_GRAPH_MYSQL_TEST_TLS"] === "true",
  );
});

test(
  "MySQL/MariaDB adapter notifies consumers when the server terminates its connection",
  { timeout: 10000 },
  async () => {
    const login = loginSchema.parse({
      adapter: "mysql",
      host: url.hostname,
      port: Number(url.port || 3306),
      database: "database_graph_test",
      username: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      tls:
        process.env["DATABASE_GRAPH_MYSQL_TEST_TLS"] === "true"
          ? "verify-full"
          : "disable",
    });
    const admin = await createConnection({
      host: login.host,
      port: login.port,
      user: login.username,
      password: login.password,
      database: "database_graph_test",
      ...(login.tls === "verify-full"
        ? { ssl: { rejectUnauthorized: true, verifyIdentity: true } }
        : {}),
    });
    const probe = databaseClient(login);
    let deadline: ReturnType<typeof setTimeout> | undefined;
    const disconnected = new Promise<Error>((resolve, reject) => {
      probe.on("error", resolve);
      deadline = setTimeout(
        () =>
          reject(new Error("The server disconnect event was not delivered.")),
        5000,
      );
    });
    try {
      await probe.connect();
      const id = (await probe.query("SELECT CONNECTION_ID() AS id")).rows[0]?.[
        "id"
      ];
      assert.match(String(id), /^\d+$/);
      const connectionId = Number(id);
      assert.ok(Number.isSafeInteger(connectionId));
      await admin.query("KILL CONNECTION ?", [connectionId]);
      const failure = await disconnected;
      assert.ok(failure instanceof Error);
      await assert.rejects(probe.query("SELECT 1"), /closed|lost|ended/i);
    } finally {
      clearTimeout(deadline);
      await probe.end().catch(() => undefined);
      await admin.end();
    }
  },
);
