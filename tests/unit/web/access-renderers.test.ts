import { TestResizeObserver } from "../../support/dom.js";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createElement } from "react";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { ReactFlow } from "@xyflow/react";
import {
  AccessCard,
  AccessLink,
  fitSelectionNodes,
} from "../../../web/AccessCanvas.js";
import { accessCanvasModel } from "../../../web/accessCanvasModel.js";
import type { AccessNode, AccessEdge } from "../../../web/accessCanvasTypes.js";
import { richGraph } from "../../support/ui-fixtures.js";

afterEach(cleanup);
test("access renderers support omitted labels, routes and style while forwarding markers and ignoring missing edge data", async () => {
  const base = accessCanvasModel(richGraph(), { kind: "database" }).nodes[0];
  assert.ok(base);
  const data = { ...base.data };
  delete data.fullLabel;
  const nodes: AccessNode[] = [
    {
      ...base,
      id: "one",
      data,
      position: { x: 0, y: 0 },
      measured: { width: 300, height: 142 },
    },
    {
      ...base,
      id: "two",
      data,
      position: { x: 500, y: 0 },
      measured: { width: 300, height: 142 },
    },
  ];
  const edges: AccessEdge[] = [
    {
      id: "empty",
      type: "access",
      source: "one",
      target: "two",
      sourceHandle: "out",
      targetHandle: "in",
    },
    {
      id: "route",
      type: "access",
      source: "one",
      target: "two",
      sourceHandle: "out",
      targetHandle: "in",
      markerEnd: "custom-arrow",
      data: {
        label: "Owned edge",
        fullLabel: "Owned edge",
        pathState: "normal",
        highlighted: false,
        labelBox: { x: 400, y: 90, width: 100, height: 30 },
      },
    },
  ];
  const labeled = edges[1];
  assert.ok(labeled?.data);
  edges.push({
    id: "unmarked",
    type: "access",
    source: "one",
    target: "two",
    sourceHandle: "out",
    targetHandle: "in",
    data: { ...labeled.data, label: "Unmarked grant" },
  });
  const Flow = ReactFlow<AccessNode, AccessEdge>;
  const view = render(
    createElement(Flow, {
      nodes,
      edges,
      nodeTypes: { access: AccessCard },
      edgeTypes: { access: AccessLink },
    }),
  );
  await act(async () => {
    TestResizeObserver.resize();
  });
  await waitFor(() =>
    assert.ok(view.container.querySelector(".access-edge-label")),
  );
  for (const header of view.container.querySelectorAll(".table-heading"))
    assert.equal(header.getAttribute("title"), data.label);
  assert.equal(
    view.container.querySelector<HTMLElement>(".access-edge-label")?.style
      .opacity,
    "1",
  );
  assert.equal(
    view.container.querySelector('.react-flow__edge[data-id="empty"] path'),
    null,
  );
  assert.ok(
    view.container.querySelector(
      '.react-flow__edge[data-id="route"] path[marker-end]',
    ),
  );
  const unmarked = view.container.querySelector(
    '.react-flow__edge[data-id="unmarked"] path',
  );
  assert.ok(unmarked);
  assert.equal(unmarked.hasAttribute("marker-end"), false);
  assert.deepEqual(fitSelectionNodes(nodes, edges, undefined, false), []);
});
