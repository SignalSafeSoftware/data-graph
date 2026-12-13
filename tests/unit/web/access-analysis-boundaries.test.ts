import { test } from "node:test";

import assert from "node:assert/strict";

import { explainAccess, membershipPath } from "../../../web/accessAnalysis.js";
import { accessCanvasModel } from "../../../web/accessCanvasModel.js";

import { richGraph } from "../../support/ui-fixtures.js";

test("access explanation handles missing membership paths, PUBLIC and direct grants, column inheritance and MySQL scopes", () => {
  const graph = richGraph();
  const grant = graph.access.grants[0];
  const object = graph.access.objects[0];
  assert.ok(grant);
  assert.ok(object);
  graph.access.grants.push(
    { ...grant, id: "direct", granteeId: "reader" },
    { ...grant, id: "public", granteeId: null },
  );
  graph.access.memberships = [];
  const inherited = explainAccess(graph, "reader", "object", "SELECT");
  assert.ok(inherited);
  assert.deepEqual(
    inherited.reasons.find((reason) => reason.kind === "Inherited")?.path,
    [],
  );
  assert.deepEqual(
    inherited.reasons.find((reason) => reason.kind === "PUBLIC")?.path,
    ["PUBLIC"],
  );
  assert.equal(
    inherited.reasons.find((reason) => reason.kind === "Direct")?.grant.id,
    "direct",
  );
  assert.equal(explainAccess(graph, "missing", "object", "SELECT"), null);
  assert.equal(explainAccess(graph, "reader", "missing", "SELECT"), null);
  assert.equal(
    explainAccess(graph, "reader", "object", "UPDATE")?.effective,
    false,
  );
  graph.access.objects.push({ ...object, id: "column", column: "id" });
  assert.equal(
    explainAccess(graph, "reader", "column", "SELECT")?.reasons.length,
    3,
  );
  graph.access.objects = graph.access.objects.filter(
    (item) => item.id !== "object",
  );
  const columnOnly = explainAccess(graph, "reader", "column", "SELECT");
  assert.ok(columnOnly);
  assert.equal(columnOnly.rowSecurity, false);
  graph.access.objects.push(
    { ...object, id: "server", kind: "server", schema: null, tableId: null },
    { ...object, id: "schema", kind: "schema", tableId: null },
    {
      ...object,
      id: "other-schema",
      kind: "schema",
      schema: "other",
      tableId: null,
    },
  );
  graph.access.grants.push(
    { ...grant, id: "server-grant", objectId: "server", granteeId: null },
    { ...grant, id: "schema-grant", objectId: "schema", granteeId: "reader" },
    {
      ...grant,
      id: "elsewhere",
      objectId: "other-schema",
      granteeId: "reader",
    },
  );
  graph.connection.adapter = "mysql";
  const scopes = explainAccess(graph, "reader", "column", "SELECT");
  assert.ok(scopes);
  assert.deepEqual(
    scopes.reasons.map((reason) => reason.grant.id),
    ["server-grant", "schema-grant"],
  );
  assert.equal(scopes.effective, null);
  graph.access.objects.push({ ...object, id: "unscoped", tableId: null });
  assert.equal(
    explainAccess(graph, "reader", "unscoped", "SELECT")?.rowSecurity,
    false,
  );
});

test("membership traversal terminates across duplicate paths and cycles without inventing access", () => {
  const graph = richGraph();
  graph.access.memberships = [
    {
      memberId: "start",
      roleId: "left",
      grantorId: "admin",
      adminOption: false,
    },
    {
      memberId: "start",
      roleId: "right",
      grantorId: "admin",
      adminOption: false,
    },
    { memberId: "left", roleId: "end", grantorId: "admin", adminOption: false },
    {
      memberId: "right",
      roleId: "end",
      grantorId: "admin",
      adminOption: false,
    },
    {
      memberId: "end",
      roleId: "start",
      grantorId: "admin",
      adminOption: false,
    },
  ];
  assert.equal(membershipPath(graph, "start", "missing"), null);
  assert.deepEqual(membershipPath(graph, "start", "end"), [
    "start",
    "left",
    "end",
  ]);
});

test("PostgreSQL membership paths use role inheritance when per-membership inheritance is absent", () => {
  const graph = richGraph();
  const reader = graph.access.roles[0];
  assert.ok(reader);
  graph.access.memberships = [
    {
      memberId: "reader",
      roleId: "readers",
      grantorId: "admin",
      adminOption: false,
    },
  ];
  reader.inherit = true;
  const inherited = accessCanvasModel(graph, {
    kind: "role",
    roleId: "reader",
  });
  assert.ok(
    inherited.edges.some(
      (edge) => edge.data?.fullLabel === "Member of" && edge.data.highlighted,
    ),
  );
  reader.inherit = false;
  const blocked = accessCanvasModel(graph, { kind: "role", roleId: "reader" });
  assert.ok(
    blocked.edges.some(
      (edge) => edge.data?.fullLabel === "Member of" && !edge.data.highlighted,
    ),
  );
});
