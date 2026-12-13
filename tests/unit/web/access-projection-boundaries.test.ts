import { test } from "node:test";

import assert from "node:assert/strict";

import { accessCanvasModel } from "../../../web/accessCanvasModel.js";
import { accessObjectNodeId } from "../../../web/accessCanvasTypes.js";
import { routeAccessEdges } from "../../../web/accessCanvasRouting.js";

import { richGraph } from "../../support/ui-fixtures.js";
import { graphSchema } from "../../../shared/contracts/graph.js";

test("access canvas represents locked dual-purpose accounts, limited MySQL scopes and unavailable membership paths", () => {
  const graph = richGraph();
  const reader = graph.access.roles[0];
  const membership = graph.access.memberships[0];
  const object = graph.access.objects[0];
  const grant = graph.access.grants[0];
  assert.ok(reader);
  assert.ok(membership);
  assert.ok(object);
  assert.ok(grant);
  reader.isRole = true;
  reader.accountLocked = true;
  membership.inheritOption = false;
  graph.access.memberships.push({ ...membership });
  graph.access.grants.push({ ...grant, id: "unrelated", granteeId: "admin" });
  let model = accessCanvasModel(graph, { kind: "role", roleId: "reader" });
  const dual = model.nodes.find(
    (node) =>
      node.data.selection.kind === "role" &&
      node.data.selection.roleId === "reader",
  );
  assert.ok(dual);
  assert.equal(dual.data.kind, "User and role");
  assert.ok(dual.data.summary.includes("Account locked"));
  assert.equal(
    model.edges.filter((edge) => edge.data?.fullLabel === "Member of").length,
    1,
  );
  graph.provider.capabilities.memberships = false;
  assert.equal(
    accessCanvasModel(graph, { kind: "database" }).edges.some(
      (edge) => edge.data?.fullLabel === "Member of",
    ),
    false,
  );
  graph.connection.adapter = "mysql";
  graph.provider.engine = "mysql";
  const readers = graph.access.roles.find((role) => role.id === "readers");
  assert.ok(readers);
  readers.isRole = true;
  graph.access.objects.push({
    ...object,
    id: "server",
    name: "Server",
    kind: "server",
    tableId: null,
    column: null,
    schema: null,
  });
  graph.access.mysqlAnalysis = {
    engine: "mysql",
    grantsComplete: true,
    membershipsComplete: false,
    defaultsComplete: false,
    defaults: [],
    activateAllOnLogin: false,
    mandatoryRoleIds: [],
    restrictionsComplete: true,
    restrictions: [
      { roleId: "reader", database: "graph_test", privileges: ["SELECT"] },
    ],
  };
  for (const privilege of [
    "SELECT",
    "UPDATE",
    "INSERT",
    "DELETE",
    "CREATE",
    "DROP",
  ])
    graph.access.grants.push({
      ...grant,
      id: "global:" + privilege,
      objectId: "server",
      privilege,
      granteeId: "reader",
      grantable: true,
    });
  model = accessCanvasModel(graph, { kind: "role", roleId: "reader" });
  assert.ok(
    model.nodes
      .find((node) => node.id === accessObjectNodeId("server"))
      ?.data.summary.includes("Global grants can have database exceptions"),
  );
  assert.ok(
    model.edges.some((edge) => edge.data?.label.includes("more privileges")),
  );
  assert.ok(
    model.edges.some((edge) => edge.data?.fullLabel.includes("grant option")),
  );
  assert.match(
    accessCanvasModel(graph, { kind: "role", roleId: "readers" }).context,
    /Role contents/,
  );
  assert.equal(
    accessCanvasModel(graph, { kind: "database" }, "", { userId: "missing" })
      .nodes.length,
    0,
  );
  assert.ok(graph.access.mysqlAnalysis);
  graph.access.mysqlAnalysis.engine = "mariadb";
  graph.access.mysqlAnalysis.restrictionsComplete = false;
  graph.provider.engine = "mariadb";
  const uncertain = accessCanvasModel(graph, {
    kind: "role",
    roleId: "reader",
  });
  assert.ok(
    uncertain.edges.some(
      (edge) =>
        edge.data?.pathState === "unknown" &&
        edge.style?.stroke === "var(--bs-warning-text-emphasis)",
    ),
  );
  graph.connection.adapter = "postgresql";
  reader.usableRoleIds = ["reader", "ghost", "readers"];
  graph.access.memberships = [
    {
      memberId: "reader",
      roleId: "ghost",
      grantorId: "admin",
      adminOption: false,
      inheritOption: true,
    },
    {
      memberId: "ghost",
      roleId: "readers",
      grantorId: "admin",
      adminOption: false,
    },
  ];
  assert.ok(
    accessCanvasModel(graph, { kind: "role", roleId: "reader" }).nodes.length >
      0,
  );
});

test("schema-valid empty principal identifiers remain isolated and do not fabricate a membership highlight", () => {
  const graph = richGraph();
  const reader = graph.access.roles[0];
  assert.ok(reader);
  reader.id = "";
  reader.usableRoleIds = ["", "readers"];
  graph.access.effectiveRoleId = "";
  graph.access.memberships = [
    {
      memberId: "",
      roleId: "readers",
      grantorId: "admin",
      adminOption: false,
      inheritOption: true,
    },
  ];
  const valid = graphSchema.parse(graph);
  const model = accessCanvasModel(valid, { kind: "role", roleId: "" });
  assert.ok(
    model.nodes.some(
      (node) =>
        node.data.selection.kind === "role" &&
        node.data.selection.roleId === "",
    ),
  );
  assert.equal(
    new Set(model.nodes.map((node) => node.id)).size,
    model.nodes.length,
  );
  assert.ok(
    model.edges.some(
      (edge) => edge.data?.fullLabel === "Member of" && !edge.data.highlighted,
    ),
  );
  assert.ok(
    model.edges.some(
      (edge) =>
        edge.data?.fullLabel.includes("SELECT") && edge.data.highlighted,
    ),
  );
});

test("temporarily overlapping access cards retain their edge without forcing an overlapping label", () => {
  const graph = richGraph();
  const model = accessCanvasModel(graph, { kind: "database" });
  const edge = model.edges.find((item) => item.data?.fullLabel === "Member of");
  assert.ok(edge);
  const source = model.nodes.find((node) => node.id === edge.source);
  const target = model.nodes.find((node) => node.id === edge.target);
  assert.ok(source);
  assert.ok(target);
  const nodes = [
    { ...source, position: { x: 0, y: 0 } },
    { ...target, position: { x: 100, y: 0 } },
  ];
  const routed = routeAccessEdges(nodes, [edge])[0];
  assert.ok(routed);
  assert.equal(routed.id, edge.id);
  assert.deepEqual(routed.data?.route, []);
  assert.equal(routed.data?.labelBox, undefined);
});
