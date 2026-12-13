import assert from "node:assert/strict";
import { test } from "node:test";
import type { DatabaseGraph } from "../../../shared/contracts/graph.js";
import type { DatabaseRole } from "../../../shared/contracts/access.js";
import { compareCatalogs } from "../../../web/comparison.js";
import { fixture, table } from "../../support/fixtures.js";

function role(id: string, canLogin: boolean): DatabaseRole {
  return {
    id,
    name: id,
    canLogin,
    inherit: true,
    superuser: false,
    createDatabase: false,
    createRole: false,
    replication: false,
    bypassRowSecurity: false,
    connectionLimit: -1,
    usableRoleIds: ["z", "a", "a"],
  };
}
function completeCatalog(): DatabaseGraph {
  return {
    ...fixture,
    tables: [
      {
        ...table("1", "accounts"),
        indexes: [
          {
            id: "index",
            name: "by_owner",
            definition: "CREATE INDEX",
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
            name: "owner_fkey",
            kind: "foreign key",
            columns: ["owner_id"],
            definition: "REFERENCES accounts",
            deferrable: false,
            initiallyDeferred: false,
            validated: true,
            referencedTableId: "1",
          },
        ],
      },
      {
        ...table("view", "account_view"),
        kind: "view",
        definition: "SELECT id FROM accounts",
      },
      {
        ...table("mv", "account_summary"),
        kind: "materialized view",
        definition: "SELECT count(*) FROM accounts",
      },
    ],
    objects: [
      {
        id: "policy",
        schema: "public",
        name: "visible",
        identity: "visible",
        kind: "policy",
        definition: "CREATE POLICY",
        tableId: "1",
        attributes: [
          { name: "b", value: "two" },
          { name: "a", value: "one" },
        ],
        policy: {
          command: "SELECT",
          permissive: true,
          roleIds: ["z", "PUBLIC", "a", "a"],
          using: "true",
          check: null,
        },
      },
      {
        id: "sequence",
        schema: "public",
        name: "seq",
        identity: "seq",
        kind: "sequence",
        definition: null,
        tableId: null,
        attributes: [],
        policy: null,
      },
    ],
    access: {
      ...fixture.access,
      roles: [role("user", true), role("a", false), role("z", false)],
      memberships: [
        { roleId: "a", memberId: "user", grantorId: "z", adminOption: false },
      ],
      objects: [
        {
          id: "database",
          kind: "database",
          name: "graph_test",
          schema: null,
          tableId: null,
          column: null,
          ownerRoleId: "a",
          rowSecurityEnabled: null,
          rowSecurityForced: null,
        },
        {
          id: "table",
          kind: "table",
          name: "accounts",
          schema: "public",
          tableId: "1",
          column: null,
          ownerRoleId: "a",
          rowSecurityEnabled: false,
          rowSecurityForced: false,
        },
        {
          id: "server",
          kind: "server",
          name: "server",
          schema: null,
          tableId: null,
          column: null,
          ownerRoleId: "a",
          rowSecurityEnabled: null,
          rowSecurityForced: null,
        },
      ],
      grants: ["database", "table", "server", "missing"].map((objectId) => ({
        id: objectId,
        objectId,
        granteeId: null,
        grantorId: "a",
        privilege: "SELECT",
        grantable: false,
        source: "explicit" as const,
      })),
    },
  };
}

test("comparison snapshots all supported metadata and reports additions and removals symmetrically", () => {
  const catalog = completeCatalog();
  const empty = { ...fixture, tables: [] };
  const added = compareCatalogs(empty, catalog);
  assert.deepEqual(
    [...new Set(added.map((item) => item.kind))],
    [
      "column",
      "constraint",
      "grant",
      "index",
      "membership",
      "policy",
      "relation",
      "role",
      "sequence",
    ],
  );
  assert.ok(
    added.every(
      (item) =>
        item.change === "added" && item.before === null && item.after !== null,
    ),
  );
  assert.ok(
    added.some(
      (item) =>
        item.kind === "constraint" &&
        item.after?.includes('[\\"public\\",\\"accounts\\"]'),
    ),
  );
  assert.equal(added.filter((item) => item.kind === "grant").length, 3);
  assert.deepEqual(
    compareCatalogs(catalog, empty).map(({ key, before, after, change }) => ({
      key,
      before,
      after,
      change,
    })),
    added.map(({ key, before, after }) => ({
      key,
      before: after,
      after: before,
      change: "removed",
    })),
  );
  assert.deepEqual(compareCatalogs(catalog, structuredClone(catalog)), []);
});

test("comparison reports changed index, constraint, access and policy properties independently of catalog IDs", () => {
  const before = completeCatalog(),
    after = structuredClone(before);
  const first = after.tables[0],
    policy = after.objects[0],
    user = after.access.roles[0],
    membership = after.access.memberships[0],
    grant = after.access.grants[0];
  assert.ok(first && policy?.policy && user && membership && grant);
  const index = first.indexes[0],
    constraint = first.constraints[0];
  assert.ok(index && constraint);
  index.unique = true;
  constraint.validated = false;
  policy.policy.command = "ALL";
  user.accountLocked = true;
  membership.adminOption = true;
  grant.grantable = true;
  const changes = compareCatalogs(before, after);
  assert.deepEqual(
    changes.map((item) => item.kind),
    ["constraint", "grant", "index", "membership", "policy", "role"],
  );
  assert.ok(
    changes.every(
      (item) => item.change === "changed" && item.before && item.after,
    ),
  );
});

test("cross-provider comparison omits capabilities absent from either side", () => {
  const before = completeCatalog(),
    after = structuredClone(before);
  after.provider.capabilities = {
    ...after.provider.capabilities,
    views: false,
    materializedViews: false,
    viewDefinitions: false,
    indexes: false,
    constraints: [],
    objects: [],
    users: false,
    roles: false,
    memberships: false,
    permissions: false,
  };
  after.tables = after.tables
    .filter((item) => item.kind === "table")
    .map((item) => ({ ...item, indexes: [], constraints: [] }));
  after.objects = [];
  after.access = { ...fixture.access };
  assert.deepEqual(compareCatalogs(before, after), []);
  const usersBefore = structuredClone(before);
  usersBefore.access.roles = usersBefore.access.roles.map((item) => ({
    ...item,
    usableRoleIds: [],
  }));
  usersBefore.access.grants = [];
  const usersOnly = structuredClone(usersBefore);
  usersOnly.provider.capabilities.roles = false;
  usersOnly.access.roles = usersOnly.access.roles.filter(
    (item) => item.canLogin,
  );
  usersOnly.access.memberships = [];
  usersOnly.provider.capabilities.memberships = false;
  usersOnly.objects = [];
  usersOnly.provider.capabilities.objects = [];
  assert.deepEqual(compareCatalogs(usersBefore, usersOnly), []);
  const rolesOnly = structuredClone(before);
  rolesOnly.provider.capabilities.users = false;
  rolesOnly.access.roles = rolesOnly.access.roles.filter(
    (item) => !item.canLogin,
  );
  rolesOnly.access.memberships = [];
  rolesOnly.provider.capabilities.memberships = false;
  rolesOnly.objects = [];
  rolesOnly.provider.capabilities.objects = [];
  assert.deepEqual(compareCatalogs(before, rolesOnly), []);
});
