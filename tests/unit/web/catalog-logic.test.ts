import assert from "node:assert/strict";
import { test } from "node:test";
import type { DatabaseGraph } from "../../../shared/contracts/graph.js";
import {
  entityLabel,
  entitySelection,
  selectedEntity,
  selectionLabel,
  dependenciesFor,
} from "../../../web/catalog.js";
import { fixture, table } from "../../support/fixtures.js";

const graph: DatabaseGraph = {
  ...fixture,
  tables: [
    {
      ...table("1", "accounts"),
      indexes: [
        {
          id: "index",
          name: "by_owner",
          definition: "",
          unique: false,
          primary: false,
          method: "btree",
          columns: ["owner_id"],
          predicate: null,
        },
      ],
      constraints: [
        {
          id: "constraint",
          name: "positive_id",
          kind: "check",
          columns: ["id"],
          definition: "",
          deferrable: false,
          initiallyDeferred: false,
          validated: true,
          referencedTableId: null,
        },
      ],
    },
  ],
  objects: [
    {
      id: "object",
      schema: "public",
      name: "seq",
      identity: "seq()",
      kind: "sequence",
      definition: null,
      tableId: null,
      attributes: [],
      policy: null,
    },
  ],
  access: {
    ...fixture.access,
    roles: [
      {
        id: "role",
        name: "reader",
        canLogin: true,
        inherit: true,
        superuser: false,
        createDatabase: false,
        createRole: false,
        replication: false,
        bypassRowSecurity: false,
        connectionLimit: -1,
        usableRoleIds: [],
      },
    ],
    objects: [
      {
        id: "permission",
        kind: "database",
        name: "database access",
        schema: null,
        tableId: null,
        column: null,
        ownerRoleId: "role",
        rowSecurityEnabled: null,
        rowSecurityForced: null,
      },
    ],
  },
};

test("catalog identities resolve relations and objects and retain readable fallbacks", () => {
  assert.deepEqual(entitySelection(graph, "relation:1"), {
    kind: "table",
    tableId: "1",
  });
  assert.deepEqual(entitySelection(graph, "object"), {
    kind: "object",
    objectId: "object",
  });
  assert.deepEqual(entitySelection(graph, "relation:missing"), {
    kind: "database",
  });
  assert.deepEqual(entitySelection(graph, "missing"), { kind: "database" });
  assert.equal(entityLabel(graph, "relation:1"), "public.accounts");
  assert.equal(entityLabel(graph, "object"), "public.seq()");
  assert.equal(entityLabel(graph, "relation:missing"), "relation:missing");
  assert.equal(
    selectedEntity({ kind: "column", tableId: "1", column: "id" }),
    "relation:1",
  );
  assert.equal(
    selectedEntity({ kind: "object", objectId: "object" }),
    "object",
  );
  assert.equal(selectedEntity({ kind: "database" }), null);
});

test("selection captions cover catalog and access objects, including metadata removed during refresh", () => {
  const cases: [Parameters<typeof selectionLabel>[1], string][] = [
    [{ kind: "role", roleId: "role" }, "reader"],
    [{ kind: "role", roleId: "missing" }, "Missing role"],
    [{ kind: "permission", objectId: "permission" }, "database access"],
    [{ kind: "permission", objectId: "missing" }, "Missing permissions"],
    [{ kind: "object", objectId: "object" }, "public.seq()"],
    [{ kind: "column", tableId: "1", column: "id" }, "public.accounts.id"],
    [{ kind: "index", tableId: "1", objectId: "index" }, "by_owner"],
    [
      { kind: "constraint", tableId: "1", objectId: "constraint" },
      "positive_id",
    ],
    [
      { kind: "index", tableId: "missing", objectId: "index" },
      "Missing object",
    ],
    [
      { kind: "constraint", tableId: "1", objectId: "missing" },
      "Missing object",
    ],
    [{ kind: "table", tableId: "1" }, "public.accounts"],
    [{ kind: "permissions" }, "Permissions"],
    [{ kind: "database" }, fixture.connection.database],
  ];
  for (const [selection, label] of cases)
    assert.equal(selectionLabel(graph, selection), label);
});

test("dependency expansion sorts peers by label and clamps traversal depth", () => {
  const value = {
    ...graph,
    dependencies: [
      {
        id: "a",
        source: "origin",
        target: "z",
        kind: "catalog" as const,
        name: "uses",
      },
      {
        id: "b",
        source: "origin",
        target: "a",
        kind: "catalog" as const,
        name: "uses",
      },
      {
        id: "c",
        source: "a",
        target: "next",
        kind: "catalog" as const,
        name: "uses",
      },
    ],
  };
  assert.deepEqual(
    dependenciesFor(value, "origin", "references", 0).map((item) => item.id),
    ["a", "z"],
  );
  assert.deepEqual(
    dependenciesFor(value, "origin", "references", 100).map((item) => [
      item.id,
      item.depth,
      item.via,
    ]),
    [
      ["a", 1, "origin"],
      ["z", 1, "origin"],
      ["next", 2, "a"],
    ],
  );
});
