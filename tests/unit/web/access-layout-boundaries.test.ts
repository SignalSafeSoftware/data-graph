import { test } from "node:test";

import assert from "node:assert/strict";

import { accessCanvasModel } from "../../../web/accessCanvasModel.js";
import { accessObjectNodeId } from "../../../web/accessCanvasTypes.js";
import { routeAccessEdges } from "../../../web/accessCanvasRouting.js";
import {
  layoutAccessCanvas,
  accessGroupBounds,
  accessGroupEdges,
} from "../../../web/accessCanvasLayout.js";
import { accessCanvasSvg } from "../../../web/accessCanvasSvg.js";

import { richGraph } from "../../support/ui-fixtures.js";

const grouping = {
  enabled: true,
  rules: [
    { prefix: "account", label: "Accounts" },
    { prefix: "read", label: "Readers" },
  ],
};

test("access grouping preserves permission scopes outside visible tables and handles detached export edges", () => {
  const graph = richGraph();
  const object = graph.access.objects[0];
  assert.ok(object);
  graph.access.objects.push(
    { ...object, id: "scope", name: "public", tableId: null, kind: "schema" },
    { ...object, id: "unseen", name: "unseen", tableId: "missing" },
  );
  const model = accessCanvasModel(graph, { kind: "database" });
  const layout = layoutAccessCanvas(model, graph, grouping, "grid", new Set());
  assert.ok(layout.groups.some((group) => group.key === "access:scope"));
  const scope = layout.nodes.find(
    (node) => node.id === accessObjectNodeId("unseen"),
  );
  assert.ok(scope);
  assert.equal(scope.data.groupKey, "access:scope");
  const ungrouped = layoutAccessCanvas(
    model,
    graph,
    { enabled: false, rules: [] },
    "columns",
    new Set(),
  );
  assert.deepEqual(ungrouped.groups, []);
  const frame = layout.groups[0];
  assert.ok(frame);
  assert.equal(
    accessGroupBounds([{ ...frame, hidden: true }], layout.nodes)[0]?.hidden,
    true,
  );
  assert.equal(accessGroupBounds([frame], [])[0], frame);
  assert.equal(
    accessGroupEdges(layout.nodes, layout.edges, "access:principals"),
    layout.edges,
  );
  assert.deepEqual(
    accessGroupEdges(layout.nodes, layout.edges, "unseen-group"),
    [],
  );
  const first = model.edges[0];
  assert.ok(first);
  const detached = { ...first, id: "detached", source: "gone" };
  const noData = { ...first, id: "missing-data" };
  delete noData.data;
  assert.equal(routeAccessEdges(model.nodes, [detached])[0], detached);
  assert.equal(routeAccessEdges(model.nodes, [noData])[0], noData);
  const nodes = model.nodes.map((node) => ({
    ...node,
    selected: false,
    data: {
      ...node.data,
      label:
        "A very long <permission> label that exceeds thirty-seven characters",
      summary: [
        "A detailed summary that exceeds forty-eight characters & retains its complete tooltip",
      ],
      pathState: "normal" as const,
    },
  }));
  const edge = {
    ...first,
    data: {
      ...(first.data ?? assert.fail("Missing edge data")),
      pathState: "inactive" as const,
      highlighted: false,
    },
  };
  const svg = accessCanvasSvg("Graph & permissions", nodes, [
    edge,
    detached,
    noData,
  ]);
  assert.match(svg, /stroke-dasharray="7 5"/);
  assert.match(svg, /Graph &amp; permissions/);
  assert.match(svg, /A very long &lt;permission&gt;/);
  assert.match(svg, /…/);
  assert.equal((svg.match(/<polyline/g) ?? []).length, 1);
});
