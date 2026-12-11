import { test } from "node:test";
import assert from "node:assert/strict";
import {
  analyzeMysqlPermission,
  mysqlSchemaMatches,
} from "../shared/mysqlPermissionAnalysis.js";
import { accessSchema, databaseRoleSchema } from "../shared/contracts.js";
const role = (id: string) =>
  databaseRoleSchema.parse({
    id,
    name: id,
    canLogin: true,
    isRole: false,
    inherit: null,
    superuser: null,
    createDatabase: null,
    createRole: null,
    replication: null,
    bypassRowSecurity: null,
    connectionLimit: null,
    usableRoleIds: [id],
  });
const access = accessSchema.parse({
  mysqlAnalysis: {
    engine: "mysql",
    grantsComplete: true,
    membershipsComplete: true,
    defaultsComplete: true,
    defaults: [{ memberId: "u", roleId: "r" }],
    activateAllOnLogin: false,
    mandatoryRoleIds: [],
    restrictionsComplete: true,
    restrictions: [],
  },
  roles: [
    { ...role("u"), usableRoleIds: ["u", "r", "parent"] },
    { ...role("r"), isRole: true, canLogin: false },
    { ...role("parent"), isRole: true, canLogin: false },
    role("other"),
  ],
  memberships: [
    { memberId: "u", roleId: "r", grantorId: "other", adminOption: true },
    { memberId: "r", roleId: "parent", grantorId: "other", adminOption: false },
    { memberId: "parent", roleId: "r", grantorId: "other", adminOption: false },
  ],
  objects: [
    {
      id: "global",
      kind: "server",
      name: "Server",
      schema: null,
      tableId: null,
      column: null,
      ownerRoleId: "",
      rowSecurityEnabled: null,
      rowSecurityForced: null,
    },
    {
      id: "schema",
      kind: "schema",
      name: "demo",
      schema: "demo",
      tableId: null,
      column: null,
      ownerRoleId: "",
      rowSecurityEnabled: null,
      rowSecurityForced: null,
    },
    {
      id: "t",
      kind: "table",
      name: "table",
      schema: "demo",
      tableId: "1",
      column: null,
      ownerRoleId: "",
      rowSecurityEnabled: null,
      rowSecurityForced: null,
    },
    {
      id: "c",
      kind: "column",
      name: "table.name",
      schema: "demo",
      tableId: "1",
      column: "name",
      ownerRoleId: "",
      rowSecurityEnabled: null,
      rowSecurityForced: null,
    },
  ],
  grants: [
    {
      id: "g",
      objectId: "schema",
      granteeId: "parent",
      grantorId: "other",
      privilege: "SELECT",
      grantable: false,
      source: "explicit",
    },
    {
      id: "col",
      objectId: "c",
      granteeId: "u",
      grantorId: "other",
      privilege: "UPDATE",
      grantable: true,
      source: "explicit",
    },
  ],
  effectiveRoleId: "u",
  effectivePrivileges: [],
});
test("effective analysis follows nested role paths, handles cycles and inherits schema/table grants onto columns", () => {
  const result = analyzeMysqlPermission(access, "u", "c", "SELECT");
  assert.equal(result.status, "allowed");
  assert.deepEqual(result.reasons[0]?.path, ["u", "r", "parent"]);
  assert.equal(result.reasons[0]?.scope, "schema: demo");
  assert.equal(
    analyzeMysqlPermission(access, "u", "t", "UPDATE").status,
    "not-granted",
  );
  assert.equal(
    analyzeMysqlPermission(access, "u", "c", "UPDATE").status,
    "allowed",
  );
});
test("inactive memberships never grant access and defaults/selected-role scenarios stay separate from live sessions", () => {
  const value = structuredClone(access);
  const u = value.roles.find((role) => role.id === "u");
  assert.ok(u);
  u.usableRoleIds = ["u"];
  assert.equal(
    analyzeMysqlPermission(value, "u", "t", "SELECT").status,
    "not-granted",
  );
  assert.equal(
    analyzeMysqlPermission(value, "u", "t", "SELECT").reasons[0]?.state,
    "inactive",
  );
  assert.equal(
    analyzeMysqlPermission(value, "u", "t", "SELECT", "defaults").status,
    "allowed",
  );
  assert.equal(
    analyzeMysqlPermission(value, "u", "t", "SELECT", "selected", ["r"]).status,
    "allowed",
  );
  assert.equal(
    analyzeMysqlPermission(value, "u", "t", "SELECT", "selected", ["other"])
      .status,
    "unknown",
  );
  assert.equal(
    analyzeMysqlPermission(value, "other", "t", "SELECT", "session").status,
    "unknown",
  );
  assert.equal(
    analyzeMysqlPermission(value, "u", "t", "SELECT", "none").status,
    "not-granted",
  );
});
test("partial revokes block global paths while explicit narrower grants can still allow access", () => {
  const value = structuredClone(access);
  value.grants = [
    {
      ...access.grants[0],
      id: "global",
      objectId: "global",
      granteeId: "u",
      grantorId: "other",
      privilege: "SELECT",
      grantable: false,
      source: "explicit",
    },
  ];
  assert.ok(value.mysqlAnalysis);
  value.mysqlAnalysis.restrictions = [
    { roleId: "u", database: "demo", privileges: ["SELECT"] },
  ];
  assert.equal(
    analyzeMysqlPermission(value, "u", "t", "SELECT").status,
    "not-granted",
  );
  assert.equal(
    analyzeMysqlPermission(value, "u", "t", "SELECT").reasons[0]?.state,
    "restricted",
  );
  value.grants.push({
    ...value.grants[0],
    id: "specific",
    objectId: "t",
    granteeId: "u",
    grantorId: "other",
    privilege: "SELECT",
    grantable: false,
    source: "explicit",
  });
  assert.equal(
    analyzeMysqlPermission(value, "u", "t", "SELECT").status,
    "allowed",
  );
});
test("unavailable metadata cannot become denied and unknown restrictions cannot become allowed", () => {
  const value = structuredClone(access);
  assert.ok(value.mysqlAnalysis);
  value.mysqlAnalysis.grantsComplete = false;
  assert.equal(
    analyzeMysqlPermission(value, "other", "t", "SELECT", "none").status,
    "unknown",
  );
  assert.equal(
    analyzeMysqlPermission(value, "u", "t", "SELECT").status,
    "allowed",
  );
  value.mysqlAnalysis.restrictionsComplete = false;
  value.grants = [
    {
      ...value.grants[0],
      id: "global",
      objectId: "global",
      granteeId: "u",
      grantorId: "other",
      privilege: "SELECT",
      grantable: false,
      source: "explicit",
    },
  ];
  assert.equal(
    analyzeMysqlPermission(value, "u", "t", "SELECT").status,
    "unknown",
  );
});
test("MariaDB accepts one selected root role; wildcard matching respects escapes and literal partial-revoke mode", () => {
  const value = structuredClone(access);
  assert.ok(value.mysqlAnalysis);
  value.mysqlAnalysis.engine = "mariadb";
  value.memberships.push({
    memberId: "u",
    roleId: "other",
    grantorId: "u",
    adminOption: false,
  });
  assert.equal(
    analyzeMysqlPermission(value, "u", "t", "SELECT", "selected", [
      "r",
      "other",
    ]).status,
    "unknown",
  );
  assert.equal(mysqlSchemaMatches("demo\\_%", "demo_test", false), true);
  assert.equal(mysqlSchemaMatches("demo\\_%", "demoXtest", false), false);
  assert.equal(mysqlSchemaMatches("demo_%", "demo_test", true), false);
  assert.equal(mysqlSchemaMatches("demo_test", "demo_test", true), true);
});

test("mandatory roles require activation and unsupported MariaDB deny rules cannot yield allowed", () => {
  const value = structuredClone(access);
  assert.ok(value.mysqlAnalysis);
  value.mysqlAnalysis.defaults = [];
  value.mysqlAnalysis.mandatoryRoleIds = ["r"];
  value.memberships = value.memberships.filter((edge) => edge.memberId !== "u");
  assert.equal(
    analyzeMysqlPermission(value, "u", "t", "SELECT", "defaults").status,
    "not-granted",
  );
  value.mysqlAnalysis.activateAllOnLogin = true;
  assert.equal(
    analyzeMysqlPermission(value, "u", "t", "SELECT", "defaults").status,
    "allowed",
  );
  value.mysqlAnalysis.engine = "mariadb";
  value.mysqlAnalysis.restrictionsComplete = false;
  assert.equal(
    analyzeMysqlPermission(value, "u", "t", "SELECT", "selected", ["r"]).status,
    "unknown",
  );
  assert.equal(
    analyzeMysqlPermission(value, "u", "c", "DELETE").status,
    "unknown",
  );
});
