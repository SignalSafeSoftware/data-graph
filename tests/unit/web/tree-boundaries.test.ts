import { test } from "node:test";

import assert from "node:assert/strict";

import { databaseTreeRows } from "../../../web/graphTreeModel.js";
import { selectionKey } from "../../../web/selection.js";
import type { Selection } from "../../../web/selection.js";

import { richGraph } from "../../support/ui-fixtures.js";

const grouping = {
  enabled: true,
  rules: [
    { prefix: "account", label: "Accounts" },
    { prefix: "read", label: "Readers" },
  ],
};

test("tree collections support view filters, column-only searches, metadata activation and collapsed sections", () => {
  const graph = richGraph();
  const first = graph.tables[0];
  assert.ok(first);
  graph.tables.push(
    { ...first, id: "view", name: "view_accounts", kind: "view" },
    {
      ...first,
      id: "materialized",
      name: "materialized_accounts",
      kind: "materialized view",
    },
  );
  const selected: Selection[] = [];
  const toggled: string[] = [];
  const base: Parameters<typeof databaseTreeRows>[0] = {
    graph,
    grouping: { enabled: false, rules: [] },
    hiddenGroups: new Set(),
    onToggleGroup: (key) => toggled.push(key),
    schema: "public",
    selection: { kind: "database" },
    onSelect: (selection) => selected.push(selection),
    search: "",
    type: "all",
    closedSections: new Set(),
    expanded: new Set(["1"]),
    searchCollapsed: new Set(),
    toggle: (key) => toggled.push(key),
    toggleFolder: (key) => toggled.push(key),
    toggleSection: (key) => toggled.push(key),
  };
  for (const [type, expected] of [
    ["view", "view"],
    ["materialized view", "materialized"],
  ] as const) {
    const rows = databaseTreeRows({ ...base, type });
    assert.deepEqual(
      rows
        .filter((row) => row.selection?.kind === "table")
        .map((row) =>
          row.selection && "tableId" in row.selection
            ? row.selection.tableId
            : "",
        ),
      [expected],
    );
    assert.ok(
      rows.some(
        (row) => row.icon === (type === "view" ? "view" : "materializedView"),
      ),
    );
  }
  const search = databaseTreeRows({
    ...base,
    search: "owner_id",
    type: "column",
  });
  assert.equal(
    search.some(
      (row) =>
        row.selection?.kind === "column" && row.selection.column === "id",
    ),
    false,
  );
  assert.equal(
    search.some(
      (row) =>
        row.selection?.kind === "column" && row.selection.column === "owner_id",
    ),
    true,
  );
  const indexSelection = {
    kind: "index",
    tableId: "1",
    objectId: "idx",
  } as const;
  const indexes = databaseTreeRows({
    ...base,
    type: "index",
    selection: indexSelection,
  });
  assert.ok(indexes.some((row) => row.key === selectionKey(indexSelection)));
  indexes.find((row) => row.key === "table:1:index")?.toggle?.();
  assert.deepEqual(selected.at(-1), { kind: "table", tableId: "1" });
  const columns = databaseTreeRows({
    ...base,
    selection: { kind: "column", tableId: "1", column: "id" },
  });
  columns.find((row) => row.key === "table:1")?.toggle?.();
  assert.deepEqual(selected.at(-1), { kind: "table", tableId: "1" });
  assert.ok(toggled.includes("table:1:index"));
  const groupedColumns = databaseTreeRows({
    ...base,
    grouping,
    selection: { kind: "column", tableId: "1", column: "id" },
  });
  assert.equal(
    groupedColumns.find((row) => row.key === "column:1:id")?.level,
    4,
  );
  const groupedIndexes = databaseTreeRows({
    ...base,
    grouping,
    selection: indexSelection,
  });
  assert.equal(
    groupedIndexes.find((row) => row.key === "index:1:idx")?.level,
    5,
  );
  const indexSearch = databaseTreeRows({ ...base, search: "account_idx" });
  assert.ok(indexSearch.some((row) => row.key === "index:1:idx"));
  assert.ok(!indexSearch.some((row) => row.key === "constraint:1:check"));
  const closed = databaseTreeRows({
    ...base,
    closedSections: new Set(["database", "views", "materialized-views"]),
  });
  assert.equal(
    closed.some((row) => row.selection?.kind === "table"),
    false,
  );
  const collapsedSearch = databaseTreeRows({
    ...base,
    search: "account",
    searchCollapsed: new Set(["1", "table:1:index"]),
  });
  assert.equal(
    collapsedSearch.some((row) => row.key === "column:1:id"),
    false,
  );
});

test("tree principal, permission and catalog folders return selection to the database when their selected branch closes", () => {
  const graph = richGraph();
  const role = graph.access.roles[0];
  const object = graph.access.objects[0];
  assert.ok(role);
  assert.ok(object);
  graph.access.roles.push({
    ...role,
    id: "locked",
    name: "Locked",
    canLogin: false,
    isRole: false,
  });
  graph.access.objects.push(
    { ...object, id: "global", name: "Global", tableId: null, schema: null },
    { ...object, id: "missing", name: "Detached", tableId: "missing" },
    { ...object, id: "column", name: "accounts.id", column: "id" },
  );
  const selected: Selection[] = [];
  const base: Parameters<typeof databaseTreeRows>[0] = {
    graph,
    grouping,
    hiddenGroups: new Set(),
    onToggleGroup: () => {},
    schema: "",
    selection: { kind: "database" },
    onSelect: (selection) => selected.push(selection),
    search: "",
    type: "all",
    closedSections: new Set(),
    expanded: new Set(),
    searchCollapsed: new Set(),
    toggle: () => {},
    toggleFolder: () => {},
    toggleSection: () => {},
  };
  const principals = databaseTreeRows({
    ...base,
    selection: { kind: "role", roleId: "reader" },
  });
  assert.equal(
    principals.find((row) => row.key === "role:locked")?.tooltip,
    "Locked account",
  );
  principals.find((row) => row.key === "users")?.toggle?.();
  principals
    .find(
      (row) => row.key.startsWith("users:group:") && row.label === "Readers",
    )
    ?.toggle?.();
  assert.equal(
    selected.filter((selection) => selection.kind === "database").length,
    2,
  );
  const permissions = databaseTreeRows({
    ...base,
    selection: { kind: "permission", objectId: "object" },
  });
  assert.equal(
    permissions.find((row) => row.key === "permission:missing")?.label,
    "Detached",
  );
  assert.equal(
    permissions.find((row) => row.key === "permission:global")?.label,
    "Global",
  );
  assert.equal(
    permissions.find((row) => row.key === "permission:column")?.label,
    "s.id",
  );
  permissions.find((row) => row.key === "permissions")?.toggle?.();
  const objects = databaseTreeRows({
    ...base,
    selection: { kind: "object", objectId: "policy" },
  });
  assert.ok(objects.some((row) => row.key === "object:policy"));
  objects.find((row) => row.key === "objects:policy")?.toggle?.();
  assert.deepEqual(selected.at(-1), { kind: "database" });
  assert.equal(
    databaseTreeRows({ ...base, type: "policy", schema: "elsewhere" }).some(
      (row) => row.key === "object:policy",
    ),
    false,
  );
});
