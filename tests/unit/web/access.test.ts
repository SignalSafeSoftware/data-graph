import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { graphSchema } from "../../../shared/contracts/graph.js";
import { databaseRoleSchema } from "../../../shared/contracts/access.js";
import type { DatabaseRole } from "../../../shared/contracts/access.js";
import type { DatabaseGraph } from "../../../shared/contracts/graph.js";
import { fixture } from "../../support/fixtures.js";
import { applicableGrants } from "../../../web/access.js";
import { filterCatalog } from "../../../web/catalogVisibility.js";
import { resolveSelection, selectionKey } from "../../../web/selection.js";
import { DatabaseTree } from "../../../web/DatabaseTree.js";
import { DatabaseProperties } from "../../../web/Properties.js";
function role(
  id: string,
  canLogin: boolean,
  usableRoleIds: string[],
): DatabaseRole {
  return {
    id,
    name: "role_" + id,
    canLogin,
    usableRoleIds,
    inherit: true,
    superuser: false,
    createDatabase: false,
    createRole: false,
    replication: false,
    bypassRowSecurity: false,
    connectionLimit: -1,
  };
}
const graph: DatabaseGraph = {
  ...fixture,
  access: {
    roles: [
      role("reader", true, ["reader", "group", "parent"]),
      role("group", false, ["group", "parent"]),
      role("parent", false, ["parent"]),
      { ...role("noinherit", true, ["noinherit"]), inherit: false },
      role("owner", true, ["owner"]),
    ],
    memberships: [
      {
        roleId: "group",
        memberId: "reader",
        grantorId: "owner",
        adminOption: true,
      },
    ],
    objects: [
      {
        id: "relation:1",
        kind: "table",
        name: "accounts",
        schema: "public",
        tableId: "1",
        column: null,
        ownerRoleId: "owner",
        rowSecurityEnabled: true,
        rowSecurityForced: true,
      },
    ],
    grants: [
      {
        id: "direct",
        objectId: "relation:1",
        granteeId: "reader",
        grantorId: "owner",
        privilege: "SELECT",
        grantable: false,
        source: "explicit",
      },
      {
        id: "inherited",
        objectId: "relation:1",
        granteeId: "parent",
        grantorId: "owner",
        privilege: "UPDATE",
        grantable: true,
        source: "explicit",
      },
      {
        id: "public",
        objectId: "relation:1",
        granteeId: null,
        grantorId: "owner",
        privilege: "REFERENCES",
        grantable: false,
        source: "explicit",
      },
    ],
    effectiveRoleId: "reader",
    effectivePrivileges: [
      {
        objectId: "relation:1",
        privileges: ["SELECT", "UPDATE", "REFERENCES"],
      },
    ],
  },
};
const grouping = { enabled: false, rules: [] };
const noop = () => {};
test("applicable grants distinguish direct, transitive inheritance, PUBLIC and NOINHERIT without assuming ownership grants", () => {
  assert.deepEqual(
    applicableGrants(graph, "reader").map(({ via }) => via),
    ["Direct", "Inherited", "PUBLIC"],
  );
  assert.deepEqual(
    applicableGrants(graph, "noinherit").map(({ via }) => via),
    ["PUBLIC"],
  );
  assert.deepEqual(
    applicableGrants(graph, "owner").map(({ via }) => via),
    ["PUBLIC"],
  );
  assert.deepEqual(applicableGrants(graph, "missing"), []);
});
test("access contracts reject authentication secrets and malformed permission booleans", () => {
  assert.equal(graphSchema.safeParse(graph).success, true);
  assert.equal(
    databaseRoleSchema.safeParse({
      ...graph.access.roles[0],
      password: "secret",
    }).success,
    false,
  );
  assert.equal(
    graphSchema.safeParse({
      ...graph,
      access: {
        ...graph.access,
        grants: [{ ...graph.access.grants[0], grantable: "yes" }],
      },
    }).success,
    false,
  );
});
test("role and object selections survive refresh and obey capabilities", () => {
  assert.deepEqual(
    resolveSelection(graph, { kind: "role", roleId: "reader" }),
    { kind: "role", roleId: "reader" },
  );
  assert.deepEqual(
    resolveSelection(graph, { kind: "permission", objectId: "relation:1" }),
    { kind: "permission", objectId: "relation:1" },
  );
  assert.deepEqual(
    resolveSelection(fixture, { kind: "permission", objectId: "relation:1" }),
    { kind: "database" },
  );
  const reduced = {
    ...graph,
    provider: {
      ...graph.provider,
      capabilities: {
        ...graph.provider.capabilities,
        users: false,
        permissions: false,
      },
    },
  };
  assert.deepEqual(
    resolveSelection(reduced, { kind: "role", roleId: "reader" }),
    { kind: "database" },
  );
  assert.deepEqual(
    resolveSelection(reduced, { kind: "role", roleId: "group" }),
    { kind: "role", roleId: "group" },
  );
  assert.deepEqual(resolveSelection(reduced, { kind: "permissions" }), {
    kind: "database",
  });
  assert.notEqual(
    selectionKey({ kind: "role", roleId: "1" }),
    selectionKey({ kind: "table", tableId: "1" }),
  );
});
test("tree exposes capability-based Users, Roles and Permissions sections", () => {
  const props = {
    graph,
    grouping,
    hiddenGroups: new Set<string>(),
    onToggleGroup: noop,
    schema: "",
    selection: { kind: "database" as const },
    onSelect: noop,
  };
  const markup = renderToStaticMarkup(createElement(DatabaseTree, props));
  assert.match(markup, />Users</);
  assert.match(markup, />Roles</);
  assert.match(markup, />Permissions</);
  const selected = renderToStaticMarkup(
    createElement(DatabaseTree, {
      ...props,
      selection: { kind: "role", roleId: "reader" },
    }),
  );
  assert.match(selected, />role_reader</);
  const hidden = renderToStaticMarkup(
    createElement(DatabaseTree, {
      ...props,
      graph: {
        ...graph,
        provider: {
          ...graph.provider,
          capabilities: {
            ...graph.provider.capabilities,
            users: false,
            roles: false,
            permissions: false,
          },
        },
      },
    }),
  );
  assert.doesNotMatch(hidden, />Users<|>Roles<|>Permissions</);
});
test("access inspectors expose grant provenance and read-only attributes, and qualify effective privileges", () => {
  const user = renderToStaticMarkup(
    createElement(DatabaseProperties, {
      graph,
      grouping,
      selection: { kind: "role", roleId: "reader" },
      onSelect: noop,
    }),
  );
  assert.match(user, /User properties/);
  assert.match(user, /Inherited/);
  assert.match(user, /PUBLIC/);
  assert.match(user, /Admin option: Yes/);
  assert.match(user, /readOnly/);
  const object = renderToStaticMarkup(
    createElement(DatabaseProperties, {
      graph,
      grouping,
      selection: { kind: "permission", objectId: "relation:1" },
      onSelect: noop,
    }),
  );
  assert.match(object, /Owner/);
  assert.match(object, /Row security enabled/);
  assert.match(object, /Connected user/);
  assert.match(object, /row-security policies/);
  assert.doesNotMatch(user + object, /type="password"|>Save<|>Delete<|>Apply</);
});
test("archive filtering removes related permission objects, grants and effective privileges", () => {
  const filtered = filterCatalog(
    {
      ...graph,
      tables: graph.tables.map((table) => ({ ...table, schema: "archive" })),
    },
    false,
  );
  assert.equal(filtered.access.objects.length, 0);
  assert.equal(filtered.access.grants.length, 0);
  assert.equal(filtered.access.effectivePrivileges.length, 0);
  assert.equal(graph.access.grants.length, 3);
});

test("access analysis respects NOINHERIT, column grants, force RLS and applicable policies", async () => {
  const { explainAccess, membershipPath } =
    await import("../../../web/accessAnalysis.js");
  const detailed: DatabaseGraph = {
    ...graph,
    access: {
      ...graph.access,
      memberships: [
        ...graph.access.memberships,
        {
          roleId: "parent",
          memberId: "group",
          grantorId: "owner",
          adminOption: false,
        },
        {
          roleId: "reader",
          memberId: "parent",
          grantorId: "owner",
          adminOption: false,
        },
      ],
      objects: [
        ...graph.access.objects,
        {
          ...graph.access.objects[0],
          id: "column:1:name",
          kind: "column",
          name: "accounts.name",
          schema: "public",
          tableId: "1",
          column: "name",
          ownerRoleId: "owner",
          rowSecurityEnabled: true,
          rowSecurityForced: true,
        },
      ],
    },
    objects: [
      {
        id: "policy:1",
        kind: "policy",
        schema: "public",
        name: "readers",
        identity: "accounts.readers",
        tableId: "1",
        definition: null,
        attributes: [],
        policy: {
          roleIds: ["parent"],
          command: "UPDATE",
          permissive: true,
          using: null,
          check: null,
        },
      },
    ],
  };
  assert.deepEqual(membershipPath(detailed, "reader", "parent"), [
    "reader",
    "group",
    "parent",
  ]);
  const inherited = explainAccess(
    detailed,
    "reader",
    "column:1:name",
    "UPDATE",
  );
  assert.equal(inherited?.reasons[0]?.kind, "Inherited");
  assert.equal(inherited?.policies.length, 1);
  assert.equal(inherited?.rowSecurityBypassed, false);
  assert.equal(
    explainAccess(detailed, "noinherit", "relation:1", "UPDATE")?.reasons
      .length,
    0,
  );
  assert.equal(
    explainAccess(detailed, "owner", "relation:1", "SELECT")?.effective,
    null,
  );
  assert.equal(
    explainAccess(detailed, "owner", "relation:1", "SELECT")
      ?.rowSecurityBypassed,
    false,
  );
});
