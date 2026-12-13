import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture } from "../../support/fixtures.js";
import {
  databaseRoleSchema,
  accessSchema,
} from "../../../shared/contracts/access.js";
import { graphSchema } from "../../../shared/contracts/graph.js";
import { accessCanvasModel } from "../../../web/accessCanvasModel.js";
import {
  accessRoleNodeId,
  accessObjectNodeId,
  ACCESS_WIDTH,
  ACCESS_HEIGHT,
} from "../../../web/accessCanvasTypes.js";
import { routeAccessEdges } from "../../../web/accessCanvasRouting.js";
import { accessCanvasSvg } from "../../../web/accessCanvasSvg.js";
import { accessCanvasStateSchema } from "../../../web/workspaces.js";
const role = (id: string, login = false) =>
  databaseRoleSchema.parse({
    id,
    name: id,
    canLogin: login,
    inherit: true,
    superuser: false,
    createDatabase: false,
    createRole: false,
    replication: false,
    bypassRowSecurity: false,
    connectionLimit: -1,
    usableRoleIds: [id],
  });
function sample() {
  return graphSchema.parse({
    ...fixture,
    access: {
      roles: [
        { ...role("u", true), usableRoleIds: ["u", "r", "p"] },
        role("r"),
        role("p"),
        role("other"),
      ],
      memberships: [
        {
          memberId: "u",
          roleId: "r",
          grantorId: "other",
          adminOption: false,
          inheritOption: true,
        },
        {
          memberId: "r",
          roleId: "p",
          grantorId: "other",
          adminOption: false,
          inheritOption: true,
        },
      ],
      objects: [
        {
          id: "u",
          kind: "table",
          name: "<Customers & partners>",
          schema: "public",
          tableId: "1",
          column: null,
          ownerRoleId: "other",
          rowSecurityEnabled: false,
          rowSecurityForced: false,
        },
      ],
      grants: [
        {
          id: "grant",
          objectId: "u",
          granteeId: "p",
          grantorId: "other",
          privilege: "SELECT",
          grantable: false,
          source: "explicit",
        },
      ],
      effectiveRoleId: "u",
      effectivePrivileges: [],
    },
  });
}
test("access canvas follows inherited grants, isolates principal IDs and dims unrelated users", () => {
  const graph = sample(),
    model = accessCanvasModel(graph, { kind: "role", roleId: "u" });
  assert.equal(model.edges.filter((edge) => edge.data?.highlighted).length, 3);
  assert.ok(
    model.nodes.find((node) => node.id === accessRoleNodeId("other"))?.data
      .dimmed,
  );
  assert.notEqual(accessRoleNodeId("u"), accessObjectNodeId("u"));
  const ids = new Set(model.nodes.map((node) => node.id));
  assert.ok(
    model.edges.every((edge) => ids.has(edge.source) && ids.has(edge.target)),
  );
  for (const [index, node] of model.nodes.entries())
    for (const other of model.nodes.slice(index + 1))
      assert.ok(
        node.position.x + ACCESS_WIDTH <= other.position.x ||
          other.position.x + ACCESS_WIDTH <= node.position.x ||
          node.position.y + ACCESS_HEIGHT <= other.position.y ||
          other.position.y + ACCESS_HEIGHT <= node.position.y,
      );
});
test("disabled inheritance is dashed and active alternate paths respect per-membership options", () => {
  const graph = sample();
  const user = graph.access.roles[0];
  assert.ok(user);
  user.usableRoleIds = ["u"];
  const membership = graph.access.memberships[0];
  assert.ok(membership);
  membership.inheritOption = false;
  let model = accessCanvasModel(graph, { kind: "role", roleId: "u" });
  assert.ok(model.edges.every((edge) => !edge.data?.highlighted));
  assert.ok(model.edges.some((edge) => edge.data?.pathState === "inactive"));
  user.usableRoleIds = ["u", "p"];
  graph.access.memberships.push({
    memberId: "u",
    roleId: "p",
    grantorId: "other",
    adminOption: false,
    inheritOption: true,
  });
  model = accessCanvasModel(graph, { kind: "role", roleId: "u" });
  assert.equal(model.edges.filter((edge) => edge.data?.highlighted).length, 2);
  assert.equal(
    model.edges.find(
      (edge) =>
        edge.source === accessRoleNodeId("u") &&
        edge.target === accessRoleNodeId("r"),
    )?.data?.highlighted,
    false,
  );
});
test("capabilities and schema filters leave no dangling edges, cycles terminate, exports escape identifiers", () => {
  const graph = sample();
  graph.access.memberships.push({
    memberId: "p",
    roleId: "r",
    grantorId: "other",
    adminOption: false,
  });
  const model = accessCanvasModel(graph, { kind: "role", roleId: "u" }),
    edges = routeAccessEdges(model.nodes, model.edges);
  assert.ok(edges.every((edge) => edge.data?.route?.length));
  const svg = accessCanvasSvg("test", model.nodes, edges);
  assert.ok(svg.includes("&lt;Customers &amp; partners&gt;"));
  assert.ok(!svg.includes("<Customers"));
  assert.equal(
    accessCanvasModel(graph, { kind: "permissions" }, "other").edges.filter(
      (edge) => edge.target === accessObjectNodeId("u"),
    ).length,
    0,
  );
  graph.provider.capabilities.permissions = false;
  assert.ok(
    accessCanvasModel(graph, { kind: "permissions" }).nodes.every(
      (node) => node.data.selection.kind !== "permission",
    ),
  );
  graph.provider.capabilities.users = false;
  graph.provider.capabilities.roles = false;
  assert.equal(accessCanvasModel(graph, { kind: "database" }).nodes.length, 0);
});
test("MySQL and MariaDB session/default role paths use read-only effective analysis", () => {
  for (const engine of ["mysql", "mariadb"] as const) {
    const graph = sample();
    graph.connection.adapter = "mysql";
    graph.provider.engine = engine;
    for (const item of graph.access.roles) item.isRole = !item.canLogin;
    graph.access = accessSchema.parse({
      ...graph.access,
      mysqlAnalysis: {
        engine,
        grantsComplete: true,
        membershipsComplete: true,
        defaultsComplete: true,
        defaults: [{ memberId: "u", roleId: "r" }],
        activateAllOnLogin: false,
        mandatoryRoleIds: [],
        restrictionsComplete: true,
        restrictions: [],
      },
    });
    let model = accessCanvasModel(graph, { kind: "role", roleId: "u" });
    assert.equal(
      model.edges.filter((edge) => edge.data?.highlighted).length,
      3,
    );
    const user = graph.access.roles[0];
    assert.ok(user);
    user.usableRoleIds = ["u"];
    model = accessCanvasModel(graph, { kind: "role", roleId: "u" });
    assert.equal(
      model.edges.filter((edge) => edge.data?.highlighted).length,
      0,
    );
    assert.ok(model.edges.some((edge) => edge.data?.pathState === "inactive"));
    graph.access.effectiveRoleId = "other";
    model = accessCanvasModel(graph, { kind: "role", roleId: "u" });
    assert.equal(
      model.edges.filter((edge) => edge.data?.highlighted).length,
      3,
    );
    assert.match(model.context, /Login defaults/);
  }
});
test("access layouts validate finite positions and reject unexpected fields", () => {
  assert.deepEqual(accessCanvasStateSchema.parse({ positions: [] }), {
    positions: [],
  });
  assert.equal(
    accessCanvasStateSchema.safeParse({
      positions: [{ key: "x", x: Infinity, y: 0 }],
    }).success,
    false,
  );
  assert.equal(
    accessCanvasStateSchema.safeParse({ positions: [], password: "secret" })
      .success,
    false,
  );
});

test("focused access canvas hides unrelated principals and objects and compacts retained paths", () => {
  const graph = sample();
  const focused = accessCanvasModel(graph, { kind: "role", roleId: "u" }, "", {
    userId: "u",
  });
  assert.equal(focused.nodes.length, 4);
  assert.equal(focused.edges.length, 3);
  assert.ok(
    !focused.nodes.some((node) => node.id === accessRoleNodeId("other")),
  );
  assert.ok(focused.edges.every((edge) => edge.data?.pathState !== "normal"));
  const overview = accessCanvasModel(graph, { kind: "role", roleId: "u" });
  const span = (nodes: typeof focused.nodes) =>
    Math.max(...nodes.map((node) => node.position.y + ACCESS_HEIGHT)) -
    Math.min(...nodes.map((node) => node.position.y));
  assert.ok(span(focused.nodes) < span(overview.nodes));
  const ids = new Set(focused.nodes.map((node) => node.id));
  assert.ok(
    focused.edges.every((edge) => ids.has(edge.source) && ids.has(edge.target)),
  );
});
test("focused access remains anchored to the user while inspecting a role or permission", () => {
  const graph = sample();
  for (const selection of [
    { kind: "role", roleId: "p" },
    { kind: "permission", objectId: "u" },
  ] as const) {
    const model = accessCanvasModel(graph, selection, "", { userId: "u" });
    assert.equal(model.nodes.length, 4);
    assert.equal(
      model.edges.filter((edge) => edge.data?.highlighted).length,
      3,
    );
    assert.match(model.context, /Paths for u/);
    assert.equal(model.nodes.filter((node) => node.selected).length, 1);
  }
});
test("focused access retains inactive and PUBLIC explanations, isolated users, and handles stale roots", () => {
  const graph = sample(),
    user = graph.access.roles.find((role) => role.id === "u");
  assert.ok(user);
  user.usableRoleIds = ["u"];
  graph.access.grants.push({
    ...graph.access.grants[0],
    id: "public",
    objectId: "u",
    granteeId: null,
    grantorId: "other",
    privilege: "SELECT",
    grantable: false,
    source: "explicit",
  });
  const model = accessCanvasModel(graph, { kind: "role", roleId: "u" }, "", {
    userId: "u",
  });
  assert.ok(model.edges.some((edge) => edge.data?.pathState === "inactive"));
  assert.ok(model.nodes.some((node) => node.data.label === "PUBLIC"));
  assert.equal(
    accessCanvasModel(graph, { kind: "role", roleId: "u" }, "hidden", {
      userId: "u",
    }).nodes.length,
    1,
  );
  const missing = accessCanvasModel(graph, { kind: "permissions" }, "", {
    userId: "missing",
  });
  assert.equal(missing.nodes.length, 0);
  assert.equal(missing.edges.length, 0);
  assert.match(missing.context, /Select a user/);
});

test("active-only paths remove inactive branches and keep direct and PUBLIC grants", () => {
  const graph = sample(),
    user = graph.access.roles.find((role) => role.id === "u");
  assert.ok(user);
  user.usableRoleIds = ["u"];
  graph.access.grants.push(
    {
      id: "direct",
      objectId: "u",
      granteeId: "u",
      grantorId: "other",
      privilege: "UPDATE",
      grantable: false,
      source: "explicit",
    },
    {
      id: "public",
      objectId: "u",
      granteeId: null,
      grantorId: "other",
      privilege: "INSERT",
      grantable: false,
      source: "explicit",
    },
  );
  const model = accessCanvasModel(graph, { kind: "role", roleId: "u" }, "", {
    userId: "u",
    activeOnly: true,
  });
  assert.equal(model.edges.length, 2);
  assert.ok(model.edges.every((edge) => edge.data?.pathState === "active"));
  assert.ok(
    !model.nodes.some((node) =>
      [accessRoleNodeId("r"), accessRoleNodeId("p")].includes(node.id),
    ),
  );
  assert.deepEqual(
    model.nodes.find((node) => node.id === accessObjectNodeId("u"))?.data
      .summary[0],
    "INSERT, UPDATE",
  );
  assert.ok(
    !model.edges.some((edge) => edge.data?.fullLabel.includes("SELECT")),
  );
  assert.match(model.context, /Active paths only/);
  const inactive = accessCanvasModel(graph, { kind: "role", roleId: "u" }, "", {
    userId: "u",
  });
  assert.ok(inactive.edges.some((edge) => edge.data?.pathState === "inactive"));
  graph.access.grants = graph.access.grants.filter(
    (grant) => grant.id === "grant",
  );
  const empty = accessCanvasModel(graph, { kind: "role", roleId: "u" }, "", {
    userId: "u",
    activeOnly: true,
  });
  assert.equal(empty.nodes.length, 1);
  assert.equal(empty.edges.length, 0);
});
test("active-only MySQL and MariaDB paths exclude uncertain privileges from combined labels and object summaries", () => {
  for (const engine of ["mysql", "mariadb"] as const) {
    const graph = sample();
    graph.connection.adapter = "mysql";
    graph.provider.engine = engine;
    graph.access.mysqlAnalysis = {
      engine,
      grantsComplete: true,
      membershipsComplete: true,
      defaultsComplete: true,
      defaults: [],
      activateAllOnLogin: false,
      mandatoryRoleIds: [],
      restrictionsComplete: true,
      restrictions: [],
    };
    graph.access.grants.push({
      id: "uncertain",
      objectId: "u",
      granteeId: "p",
      grantorId: "other",
      privilege: "USAGE",
      grantable: false,
      source: "explicit",
    });
    const model = accessCanvasModel(
      graph,
      { kind: "permission", objectId: "u" },
      "",
      { userId: "u", activeOnly: true },
    );
    assert.equal(model.edges.length, 3);
    assert.ok(model.edges.every((edge) => edge.data?.pathState === "active"));
    assert.ok(
      !model.edges.some((edge) => edge.data?.fullLabel.includes("USAGE")),
    );
    assert.equal(
      model.nodes.find((node) => node.id === accessObjectNodeId("u"))?.data
        .summary[0],
      "SELECT",
    );
  }
});
