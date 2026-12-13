import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { fixture } from "../../support/fixtures.js";
import { databaseRoleSchema } from "../../../shared/contracts/access.js";
import { parseGrantee } from "../../../server/database/mysql/access.js";
import { DatabaseTree } from "../../../web/DatabaseTree.js";
import { AccessProperties } from "../../../web/AccessProperties.js";
import {
  isDatabaseRole,
  isDatabaseUser,
  applicableGrants,
} from "../../../web/access.js";
import { explainAccess } from "../../../web/accessAnalysis.js";
import { resolveSelection } from "../../../web/selection.js";
import type { DatabaseGraph } from "../../../shared/contracts/graph.js";
const account = (id: string, isRole: boolean, canLogin: boolean | null) =>
  databaseRoleSchema.parse({
    id,
    name: id,
    isRole,
    canLogin,
    accountLocked: canLogin === false,
    inherit: null,
    superuser: null,
    createDatabase: null,
    createRole: null,
    replication: null,
    bypassRowSecurity: null,
    connectionLimit: null,
    usableRoleIds: [id],
  });
const graph: DatabaseGraph = {
  ...fixture,
  connection: { ...fixture.connection, adapter: "mysql" },
  access: {
    notes: ["Inspection is limited."],
    effectivePrivilegesAuthoritative: false,
    roles: [
      account("locked_user", false, false),
      account("dual_role", true, true),
      account("reader_role", true, null),
    ],
    memberships: [],
    objects: [
      {
        id: "server",
        kind: "server",
        name: "Server-wide privileges",
        schema: null,
        tableId: null,
        column: null,
        ownerRoleId: "",
        rowSecurityEnabled: null,
        rowSecurityForced: null,
      },
    ],
    grants: [
      {
        id: "g",
        objectId: "server",
        granteeId: "reader_role",
        grantorId: "unreported",
        privilege: "SELECT",
        grantable: false,
        source: "explicit",
      },
    ],
    effectiveRoleId: "locked_user",
    effectivePrivileges: [],
  },
};
test("quoted MySQL identities preserve hosts, @ characters, apostrophes and escaping", () => {
  assert.deepEqual(parseGrantee("'a@b'@'host%'"), ["a@b", "host%"]);
  assert.deepEqual(parseGrantee("'o''brien'@'localhost'"), [
    "o'brien",
    "localhost",
  ]);
  assert.deepEqual(parseGrantee("'o\\'brien'@'%'"), ["o'brien", "%"]);
  assert.deepEqual(parseGrantee("maria_role"), ["maria_role", ""]);
});
test("locked accounts remain users, role accounts can be users and roles, and selection respects either capability", () => {
  const locked = graph.access.roles[0],
    dual = graph.access.roles[1];
  assert.ok(locked && dual);
  assert.equal(isDatabaseUser(locked), true);
  assert.equal(isDatabaseRole(locked), false);
  assert.equal(isDatabaseUser(dual), true);
  assert.equal(isDatabaseRole(dual), true);
  const value = {
    ...graph,
    provider: {
      ...graph.provider,
      capabilities: { ...graph.provider.capabilities, users: false },
    },
  };
  assert.deepEqual(resolveSelection(value, { kind: "role", roleId: dual.id }), {
    kind: "role",
    roleId: dual.id,
  });
  const markup = renderToStaticMarkup(
    createElement(DatabaseTree, {
      graph,
      grouping: { enabled: false, rules: [] },
      hiddenGroups: new Set<string>(),
      onToggleGroup: () => {},
      schema: "",
      selection: { kind: "role", roleId: locked.id },
      onSelect: () => {},
    }),
  );
  assert.match(markup, />locked_user</);
  assert.match(markup, />Users</);
  assert.match(markup, />Roles</);
});
test("MySQL inspector omits PostgreSQL attributes and never interprets unavailable effective access as denial", () => {
  const user = renderToStaticMarkup(
    createElement(AccessProperties, {
      graph,
      selection: { kind: "role", roleId: "locked_user" },
      onSelect: () => {},
    }),
  );
  assert.match(user, /User properties/);
  assert.match(user, /aria-label="Editor"/);
  assert.match(user, /accordion-flush/);
  assert.match(user, /Account locked/);
  assert.doesNotMatch(
    user,
    /Superuser|Bypass row security|Role inheritance attribute/,
  );
  const object = renderToStaticMarkup(
    createElement(AccessProperties, {
      graph,
      selection: { kind: "permission", objectId: "server" },
      onSelect: () => {},
    }),
  );
  assert.match(object, /aria-label="Editor"/);
  assert.match(object, /accordion-flush/);
  assert.match(object, /Not evaluated by this adapter/);
  assert.match(object, /Not reported/);
  assert.doesNotMatch(object, />Owner</);
  assert.equal(
    explainAccess(graph, "locked_user", "server", "SELECT")?.effective,
    null,
  );
  assert.equal(applicableGrants(graph, "locked_user").length, 0);
  const enabled = {
    ...graph,
    access: {
      ...graph.access,
      roles: graph.access.roles.map((role) =>
        role.id === "locked_user"
          ? { ...role, usableRoleIds: [role.id, "reader_role"] }
          : role,
      ),
    },
  };
  assert.equal(applicableGrants(enabled, "locked_user")[0]?.via, "Inherited");
});
