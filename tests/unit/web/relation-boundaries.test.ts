import { test } from "node:test";

import assert from "node:assert/strict";

import { packCanvasGroups } from "../../../web/canvasPacking.js";
import { createEdges } from "../../../web/relationEdges.js";
import { createNodes } from "../../../web/graph.js";

import { fixture } from "../../support/fixtures.js";

test("relationship edges use measured dimensions, dim unrelated selections and reject incomplete composite metadata", () => {
  const nodes = createNodes(fixture.tables, fixture).map((node) => ({
    ...node,
    measured: { width: 500, height: 250 },
  }));
  const edges = createEdges(fixture, fixture.tables, "3", nodes);
  assert.equal(edges.length, 2);
  assert.equal(
    edges.every((edge) => edge.style?.opacity === 0.25),
    true,
  );
  assert.equal(
    edges.every((edge) => edge.data?.route?.length),
    true,
  );
  const graph = structuredClone(fixture);
  const key = graph.foreignKeys[0];
  assert.ok(key);
  key.targetColumns = [];
  assert.throws(
    () => createEdges(graph, graph.tables, null),
    /Incomplete foreign key/,
  );
  const packed = packCanvasGroups(
    [
      {
        key: "one",
        label: "One",
        hidden: false,
        items: [{ id: "a", width: 100, height: 100 }],
      },
      {
        key: "two",
        label: "Two",
        hidden: true,
        items: [{ id: "b", width: 100, height: 100 }],
      },
    ],
    "rows",
  );
  assert.equal(packed.groups[0]?.x, packed.groups[1]?.x);
  assert.ok((packed.groups[1]?.y ?? 0) > (packed.groups[0]?.y ?? 0));
});
