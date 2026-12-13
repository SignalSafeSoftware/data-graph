import { getEdgeLabelSize } from "@signalsafe/tree-spec-editor-core";
import type { Point, Obstacle } from "../../../web/routing.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  orthogonalRoute,
  crossesObstacle,
  routeLabel,
} from "../../../web/routing.js";
import { createEdges } from "../../../web/relationEdges.js";
import { createNodes } from "../../../web/graph.js";
import { tableHeight } from "../../../web/tableGeometry.js";
import { fixture } from "../../support/fixtures.js";
test("orthogonal routes avoid cards, including blockers and self references", () => {
  const obstacles = [
    { x: 0, y: 0, width: 340, height: 300 },
    { x: 460, y: 0, width: 340, height: 500 },
    { x: 920, y: 0, width: 340, height: 300 },
  ];
  for (const [start, end] of [
    [
      { x: 358, y: 100 },
      { x: 902, y: 100 },
    ],
    [
      { x: 358, y: 100 },
      { x: -18, y: 100 },
    ],
  ] as const) {
    const route = orthogonalRoute(start, end, obstacles, 0);
    assert.ok(route.length >= 4);
    assert.deepEqual(route[0], start);
    assert.deepEqual(route.at(-1), end);
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1],
        b = route[i];
      assert.ok(a && b);
      for (const box of obstacles)
        assert.equal(crossesObstacle(a, b, box), false);
    }
    const label = routeLabel(route, obstacles, []);
    assert.ok(label);
  }
});
test("dense grouped schemas retain every relationship and route around every table", () => {
  const base = fixture.tables[0];
  assert.ok(base);
  const tables = Array.from({ length: 80 }, (_, index) => ({
    ...base,
    id: String(index),
    name: `${index < 36 ? "content" : "management"}_${index}`,
    columns: base.columns,
  }));
  const keys = Array.from({ length: 172 }, (_, index) => ({
    id: `f${index}`,
    name: `foreign_key_${index}`,
    source: String(index % 80),
    target: String((index * 7 + 11) % 80),
    sourceColumns: [base.columns[0]?.name ?? "id"],
    targetColumns: [base.columns[0]?.name ?? "id"],
    onDelete: "NO ACTION",
    onUpdate: "NO ACTION",
    definition: "fixture",
  }));
  const graph = { ...fixture, tables, foreignKeys: keys };
  const nodes = createNodes(tables, graph, {
    enabled: true,
    rules: [
      { prefix: "content_", label: "Content" },
      { prefix: "management_", label: "Management" },
    ],
  });
  const started = performance.now();
  const edges = createEdges(graph, tables, null, nodes);
  assert.equal(edges.length, 172);
  assert.ok(
    performance.now() - started < 10000,
    "Dense routing must stay bounded",
  );
  assert.ok(
    edges.filter((edge) => edge.data?.label).length > edges.length * 0.8,
  );
  for (const edge of edges) {
    const route = edge.data?.route;
    assert.ok(route && route.length >= 2, edge.id);
    for (let index = 1; index < route.length; index++) {
      const a: Point | undefined = route[index - 1];
      const b: Point | undefined = route[index];
      assert.ok(a && b);
      for (const node of nodes)
        assert.equal(
          crossesObstacle(a, b, {
            ...node.position,
            width: 340,
            height: tableHeight(node.data.table),
          }),
          false,
          `${edge.id} crosses ${node.id}`,
        );
    }
  }
});

test("vertical routing channels receive horizontal wrapped label boxes using shared scenario sizing", () => {
  const text =
    "fk_content_courseattempt_restart_original_run_id_content_courseattempt";
  const obstacles = [
    { x: 0, y: 0, width: 340, height: 800 },
    { x: 460, y: 0, width: 340, height: 800 },
  ];
  const label = routeLabel(
    [
      { x: 400, y: 0 },
      { x: 400, y: 800 },
    ],
    obstacles,
    [],
    text,
  );
  assert.ok(label);
  assert.equal("vertical" in label, false);
  const shared = getEdgeLabelSize(undefined, text);
  assert.ok(label.width <= shared.width && label.width >= 96);
  assert.ok(label.height >= shared.height && label.height > 18);
  for (const box of obstacles)
    assert.ok(
      label.x - label.width / 2 >= box.x + box.width ||
        label.x + label.width / 2 <= box.x ||
        label.y - label.height / 2 >= box.y + box.height ||
        label.y + label.height / 2 <= box.y,
    );
});

test("congestion separates repeated routes instead of stacking their long segments", () => {
  const obstacles = [{ x: 200, y: 100, width: 200, height: 200 }];
  const start = { x: 0, y: 200 },
    end = { x: 600, y: 200 };
  const congestion = new Map<string, number>();
  const first = orthogonalRoute(start, end, obstacles, 0, congestion);
  const second = orthogonalRoute(start, end, obstacles, 0, congestion);
  assert.ok(first.length > 2 && second.length > 2);
  assert.notDeepEqual(
    second,
    first,
    "A free opposite channel must be preferred over reusing the occupied route",
  );
});

test("crowded label placement reserves space and never falls back to overlapping labels", () => {
  const obstacles = [
    { x: 0, y: 0, width: 340, height: 800 },
    { x: 660, y: 0, width: 340, height: 800 },
  ];
  const occupied: Obstacle[] = [];
  const boxesOverlap = (a: Obstacle, b: Obstacle) =>
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y;
  for (let index = 0; index < 12; index++) {
    const previous = [...occupied];
    const label = routeLabel(
      [
        { x: 500, y: -200 },
        { x: 500, y: 1000 },
      ],
      obstacles,
      occupied,
      `foreign_key_long_relationship_name_${index}`,
    );
    if (!label) continue;
    const box = {
      x: label.x - label.width / 2,
      y: label.y - label.height / 2,
      width: label.width,
      height: label.height,
    };
    for (const other of [...obstacles, ...previous])
      assert.equal(boxesOverlap(box, other), false);
  }
  assert.ok(occupied.length >= 6, "Use free positions along a crowded channel");
});

test("a crowded edge keeps its name in a free callout with a connector", () => {
  const occupied: Obstacle[] = [{ x: 350, y: 450, width: 300, height: 100 }];
  const label = routeLabel(
    [
      { x: 400, y: 500 },
      { x: 600, y: 500 },
    ],
    [],
    occupied,
    "crowded_relationship",
  );
  assert.ok(label?.anchor);
  assert.deepEqual(label.anchor, { x: 500, y: 500 });
  assert.ok(
    label.y + label.height / 2 < 450 || label.y - label.height / 2 > 550,
  );
});

test("routing terminates safely when browser measurements contain a non-finite coordinate", () => {
  const end = { x: 10, y: 10 };
  assert.deepEqual(orthogonalRoute({ x: NaN, y: 0 }, end, [], 0), [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    end,
  ]);
  assert.deepEqual(orthogonalRoute({ x: 0, y: NaN }, end, [], 0), []);
  assert.deepEqual(orthogonalRoute({ x: NaN, y: NaN }, end, [], 0), []);
});
