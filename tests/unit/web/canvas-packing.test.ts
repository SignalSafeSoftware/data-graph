import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture, table } from "../../support/fixtures.js";
import { databaseRoleSchema } from "../../../shared/contracts/access.js";
import { defaultGrouping, tableGroups } from "../../../web/grouping.js";
import {
  createNodes,
  groupBounds,
  separateCanvasGroups,
} from "../../../web/graph.js";
import { packCanvasGroups } from "../../../web/canvasPacking.js";
import { accessCanvasModel } from "../../../web/accessCanvasModel.js";
import { routeAccessEdges } from "../../../web/accessCanvasRouting.js";
import {
  layoutAccessCanvas,
  accessGroupBounds,
  accessGroupEdges,
} from "../../../web/accessCanvasLayout.js";
import { accessCanvasSvg } from "../../../web/accessCanvasSvg.js";
const tables = Array.from({ length: 75 }, (_, index) =>
  table(
    String(index),
    ["account", "content", "management", "simulators", "training", "workspace"][
      index % 6
    ] +
      "_" +
      index,
  ),
);
const grouping = defaultGrouping(tables);
function overlaps(
  a: { x: number; y: number; width: number; height: number },
  b: typeof a,
) {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}
test("compact packing wraps large groups and keeps cards and group frames disjoint", () => {
  const packed = packCanvasGroups([
    {
      key: "content",
      label: "Content",
      hidden: false,
      items: Array.from({ length: 40 }, (_, index) => ({
        id: String(index),
        width: 300,
        height: 142,
      })),
    },
    {
      key: "users",
      label: "Users",
      hidden: false,
      items: [{ id: "user", width: 300, height: 142 }],
    },
  ]);
  assert.ok(
    new Set([...packed.positions.values()].map((point) => point.x)).size > 1,
  );
  assert.ok(
    new Set([...packed.positions.values()].map((point) => point.y)).size > 1,
  );
  for (const [index, frame] of packed.groups.entries())
    for (const other of packed.groups.slice(index + 1))
      assert.ok(!overlaps(frame, other));
  const cards = [...packed.positions.values()].map((point) => ({
    ...point,
    width: 300,
    height: 142,
  }));
  for (const [index, card] of cards.entries())
    for (const other of cards.slice(index + 1))
      assert.ok(!overlaps(card, other));
  const varied = packCanvasGroups([
    {
      key: "varied",
      label: "Varied",
      hidden: false,
      items: [1000, 100, 100, 100, 100, 100, 100].map((height, index) => ({
        id: String(index),
        width: 300,
        height,
      })),
    },
  ]);
  assert.ok(
    (varied.groups[0]?.height ?? Infinity) <= 1200,
    "short cards should fill columns beside a tall table",
  );
  const width = Math.max(
      ...packed.groups.map((group) => group.x + group.width),
    ),
    height = Math.max(...packed.groups.map((group) => group.y + group.height));
  assert.ok(width / height > 0.5 && width / height < 3);
});
test("table grid keeps configured prefixes together, honors collapse and avoids long strips", () => {
  const graph = { ...fixture, tables, foreignKeys: [] };
  const nodes = createNodes(tables, graph, grouping, "grid"),
    frames = groupBounds(nodes, grouping, new Set());
  assert.equal(nodes.length, 75);
  assert.equal(frames.length, 6);
  for (const frame of frames) {
    const members = nodes.filter((node) =>
      node.data.table.name.startsWith(frame.label.toLowerCase() + "_"),
    );
    assert.ok(new Set(members.map((node) => node.position.x)).size > 1);
    assert.ok(new Set(members.map((node) => node.position.y)).size > 1);
  }
  const collapsed = createNodes(
    tables,
    graph,
    grouping,
    "grid",
    new Set(["prefix:content_"]),
  );
  assert.ok(
    groupBounds(collapsed, grouping, new Set(["prefix:content_"])).find(
      (frame) => frame.key === "prefix:content_",
    )?.hidden,
  );
});
test("access layout reuses prefix groups, shortens names, filters hidden edges and updates dragged group bounds", () => {
  const role = databaseRoleSchema.parse({
    id: "reader",
    name: "reader",
    canLogin: true,
    inherit: true,
    superuser: false,
    createDatabase: false,
    createRole: false,
    replication: false,
    bypassRowSecurity: false,
    connectionLimit: -1,
    usableRoleIds: ["reader"],
  });
  const graph = {
    ...fixture,
    tables,
    access: {
      roles: [role],
      memberships: [],
      objects: tables.map((table) => ({
        id: "object:" + table.id,
        kind: "table" as const,
        name: table.name,
        schema: "public",
        tableId: table.id,
        column: null,
        ownerRoleId: "reader",
        rowSecurityEnabled: false,
        rowSecurityForced: false,
      })),
      grants: tables.map((table) => ({
        id: "grant:" + table.id,
        objectId: "object:" + table.id,
        granteeId: "reader",
        grantorId: "reader",
        privilege: "SELECT",
        grantable: false,
        source: "explicit" as const,
      })),
      effectiveRoleId: "reader",
      effectivePrivileges: [],
    },
  };
  const model = accessCanvasModel(
    graph,
    { kind: "role", roleId: "reader" },
    "",
    { userId: "reader", activeOnly: true },
  );
  const layout = layoutAccessCanvas(model, graph, grouping, "grid", new Set());
  assert.equal(layout.groups.length, 7);
  assert.equal(layout.nodes.length, 76);
  const routed = routeAccessEdges(layout.nodes, layout.edges);
  assert.ok(
    routed.every((edge) => (edge.data?.route?.length ?? 0) > 0),
    "tight group gutters must route without falling back to diagonal edges",
  );
  for (const edge of routed) {
    const points = edge.data?.route ?? [];
    assert.ok(
      points.every(
        (point, index) =>
          index === 0 ||
          point.x === points[index - 1]?.x ||
          point.y === points[index - 1]?.y,
      ),
    );
  }
  const focusedEdges = accessGroupEdges(
    layout.nodes,
    layout.edges,
    "prefix:content_",
  );
  assert.equal(
    focusedEdges.length,
    tables.filter((table) => table.name.startsWith("content_")).length,
  );
  assert.equal(
    accessGroupEdges(layout.nodes, layout.edges, null).length,
    layout.edges.length,
  );
  const content = layout.nodes.find(
    (node) => node.data.groupKey === "prefix:content_",
  );
  assert.ok(content);
  assert.ok(!content.data.label.startsWith("content_"));
  assert.match(content.data.fullLabel ?? "", /^content_/);
  const hidden = layoutAccessCanvas(
    model,
    graph,
    grouping,
    "grid",
    new Set(["prefix:content_"]),
  );
  const visible = new Set(
    hidden.nodes.filter((node) => !node.hidden).map((node) => node.id),
  );
  assert.ok(
    hidden.edges.every(
      (edge) => visible.has(edge.source) && visible.has(edge.target),
    ),
  );
  assert.equal(
    hidden.groups.find((group) => group.key === "prefix:content_")?.hidden,
    true,
  );
  content.position = { x: -1000, y: -1000 };
  const frames = accessGroupBounds(layout.groups, layout.nodes);
  assert.ok(
    (frames.find((frame) => frame.key === "prefix:content_")?.x ?? 0) < -1000,
  );
  assert.match(accessCanvasSvg("test", layout.nodes, [], frames), />Content</);
});

test("rendered group heights remain separated and normalization is stable", () => {
  const graph = { ...fixture, tables, foreignKeys: [] };
  const nodes = createNodes(tables, graph, grouping, "grid").map((node) => ({
    ...node,
    measured: { width: 300, height: 1800 },
  }));
  const separated = separateCanvasGroups(nodes, grouping, new Set());
  const frames = groupBounds(separated, grouping, new Set());
  for (const [index, frame] of frames.entries())
    for (const other of frames.slice(index + 1))
      assert.ok(
        !overlaps(
          { ...frame, width: frame.width + 179, height: frame.height + 179 },
          other,
        ),
      );
  assert.equal(separateCanvasGroups(separated, grouping, new Set()), separated);
  for (const group of tableGroups(tables, grouping)) {
    const offsets = group.tables.map((table) => {
      const before = nodes.find((node) => node.id === table.id);
      const after = separated.find((node) => node.id === table.id);
      return (after?.position.y ?? 0) - (before?.position.y ?? 0);
    });
    assert.equal(new Set(offsets).size, 1);
  }
});

test("zoomed-out captions reserve space beyond small group frames", () => {
  const smallTables = [table("a", "account_one"), table("b", "content_one")];
  const rules = defaultGrouping(smallTables);
  const nodes = createNodes(
    smallTables,
    { ...fixture, tables: smallTables },
    rules,
    "grid",
  );
  const separated = separateCanvasGroups(nodes, rules, new Set(), 0.05);
  const frames = groupBounds(separated, rules, new Set());
  assert.ok((frames[1]?.y ?? 0) - (frames[0]?.y ?? 0) > 500);
  assert.equal(
    separateCanvasGroups(separated, rules, new Set(), 0.05),
    separated,
  );
});

test("fractional viewport spacing settles after one adjustment", () => {
  const graph = { ...fixture, tables, foreignKeys: [] };
  const nodes = createNodes(tables, graph, grouping, "grid").map((node) => ({
    ...node,
    position: { x: node.position.x + 0.13, y: node.position.y + 0.37 },
  }));
  const separated = separateCanvasGroups(nodes, grouping, new Set(), 0.095331);
  assert.equal(
    separateCanvasGroups(separated, grouping, new Set(), 0.095331),
    separated,
  );
});

test("packing empty groups keeps a usable collapsed placeholder and bounds include negative coordinates", async () => {
  const { canvasBounds } = await import("../../../web/canvasPacking.js");
  assert.equal(canvasBounds([]), undefined);
  assert.deepEqual(
    canvasBounds([
      { x: -100, y: -30, width: 10, height: 20 },
      { x: 5, y: 15, width: 30, height: 40 },
    ]),
    { x: -100, y: -30, width: 135, height: 85 },
  );
  const packed = packCanvasGroups([
    { key: "empty", label: "Empty", hidden: true, items: [] },
  ]);
  assert.equal(packed.positions.size, 0);
  assert.equal(packed.groups[0]?.width, 300);
  assert.equal(packed.groups[0]?.hidden, true);
});
