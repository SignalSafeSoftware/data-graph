import { connectionTableScope } from "../../../web/databaseTable.js";
import { fixture } from "../../support/fixtures.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  loadVisibleColumns,
  saveVisibleColumns,
  tableColumnLayout,
  tablePreferences,
  tableViewKey,
} from "../../../web/tableViewPreferences.js";
test("table preferences survive store recreation and isolate database, user and view", () => {
  const old = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    },
  });
  try {
    const scope = {
      application: "database-graph",
      company: "database-a",
      user: "reader",
    };
    const key = tableViewKey(scope, "rows:table");
    saveVisibleColumns(key, new Set(["name"]));
    assert.deepEqual([...loadVisibleColumns(key, ["id", "name"])], ["name"]);
    saveVisibleColumns(key, new Set());
    assert.deepEqual([...loadVisibleColumns(key, ["id", "name"])], []);
    saveVisibleColumns(key, new Set(["name"]));
    const saved = {
      version: 1 as const,
      tableId: "rows:table",
      scope: "scope",
      pageSize: 25,
      sort: [{ column: "name", direction: "desc" as const }],
      filters: [
        { column: "name", operator: "contains" as const, value: "phishing" },
      ],
    };
    const layout = [
      { column: "name", width: 320 },
      { column: "id", width: 210 },
    ];
    tableColumnLayout(key).write(layout);
    assert.deepEqual(tableColumnLayout(key).read(), layout);
    tablePreferences(key).write(saved);
    assert.deepEqual(tablePreferences(key).read(), saved);
    for (const different of [
      tableViewKey({ ...scope, user: "other" }, "rows:table"),
      tableViewKey({ ...scope, company: "other" }, "rows:table"),
      tableViewKey(scope, "schema:table"),
    ]) {
      assert.equal(tablePreferences(different).read(), undefined);
      assert.equal(tableColumnLayout(different).read(), undefined);
    }
    assert.deepEqual([...loadVisibleColumns(key, ["id"])], ["id"]);
    values.set(key + ":columns", "invalid-json");
    assert.deepEqual(
      [...loadVisibleColumns(key, ["id", "name"])],
      ["id", "name"],
    );
    assert.equal(values.get(key + ":columns"), "invalid-json");
  } finally {
    if (old) Object.defineProperty(globalThis, "localStorage", old);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});

test("shared table scopes preserve stored identities and isolate server versus database preferences", () => {
  const connection = fixture.connection;
  const scope = connectionTableScope(connection);
  assert.equal(
    scope.company,
    JSON.stringify([
      connection.adapter,
      connection.host,
      connection.port,
      connection.database,
    ]),
  );
  assert.deepEqual(
    connectionTableScope({ ...connection, serverVersion: "upgraded" }),
    scope,
  );
  assert.notDeepEqual(
    connectionTableScope({ ...connection, database: "another" }),
    scope,
  );
  assert.deepEqual(
    connectionTableScope({ ...connection, database: "another" }, "server"),
    connectionTableScope(connection, "server"),
  );
});

test("unreadable or blocked optional preferences do not prevent browsing or saving table settings", () => {
  const old = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  let blocked = false;
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: () => {
        if (blocked) throw new Error("blocked");
        return "invalid-json";
      },
      setItem: () => {
        throw new Error("quota");
      },
    },
  });
  try {
    for (const blockedState of [false, true]) {
      blocked = blockedState;
      assert.equal(tablePreferences("table").read(), undefined);
      assert.equal(tableColumnLayout("table").read(), undefined);
      assert.deepEqual([...loadVisibleColumns("table", ["id"])], ["id"]);
    }
    assert.doesNotThrow(() =>
      tablePreferences("table").write({
        version: 1,
        tableId: "table",
        scope: "scope",
        pageSize: 25,
        sort: [],
        filters: [],
      }),
    );
    assert.doesNotThrow(() =>
      tableColumnLayout("table").write([{ column: "id", width: 100 }]),
    );
    assert.doesNotThrow(() => saveVisibleColumns("table", new Set(["id"])));
  } finally {
    if (old) Object.defineProperty(globalThis, "localStorage", old);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
