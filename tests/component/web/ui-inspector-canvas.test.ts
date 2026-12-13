import { dom } from "../../support/dom.js";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createElement as h } from "react";
import type { ComponentProps } from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { Position, ReactFlow, ReactFlowProvider } from "@xyflow/react";
import { TableCard } from "../../../web/TableCard.js";
import { CanvasGroups } from "../../../web/CanvasGroups.js";
import { RelationshipEdge } from "../../../web/RelationshipEdge.js";
import type { GroupBounds } from "../../../web/canvasTypes.js";
import { richGraph } from "../../support/ui-fixtures.js";

const descriptors = new Map<string, PropertyDescriptor | undefined>();
for (const name of [
  "offsetWidth",
  "offsetHeight",
  "clientWidth",
  "clientHeight",
])
  descriptors.set(
    name,
    Object.getOwnPropertyDescriptor(dom.window.HTMLElement.prototype, name),
  );
afterEach(() => {
  cleanup();
  for (const [name, descriptor] of descriptors) {
    if (descriptor)
      Object.defineProperty(dom.window.HTMLElement.prototype, name, descriptor);
    else Reflect.deleteProperty(dom.window.HTMLElement.prototype, name);
  }
});
function dimensions() {
  for (const name of descriptors.keys())
    Object.defineProperty(dom.window.HTMLElement.prototype, name, {
      configurable: true,
      get: () => (name.endsWith("Width") ? 800 : 600),
    });
}

test("table cards retain complete column metadata, selected styling and column navigation across relation kinds", () => {
  const graph = richGraph();
  const table = graph.tables[0];
  assert.ok(table);
  const field = table.columns[0];
  assert.ok(field);
  field.defaultValue = "nextval('accounts')";
  field.comment = "Identifier";
  const selected: string[][] = [];
  const props: ComponentProps<typeof TableCard> = {
    id: table.id,
    type: "table",
    data: {
      table,
      displayName: "Accounts",
      selectedColumn: "id",
      foreignKeyColumns: ["owner_id"],
      groupColors: { background: "var(--bs-primary)", foreground: "white" },
      onSelectColumn: (id, name) => selected.push([id, name]),
    },
    selected: true,
    dragging: false,
    zIndex: 0,
    selectable: true,
    deletable: false,
    draggable: true,
    isConnectable: false,
    positionAbsoluteX: 0,
    positionAbsoluteY: 0,
  };
  const view = render(h(ReactFlowProvider, null, h(TableCard, props)));
  fireEvent.click(screen.getByRole("button", { name: "accounts.id" }));
  assert.deepEqual(selected, [["1", "id"]]);
  assert.match(
    screen.getByRole("button", { name: "accounts.id" }).title,
    /Primary key · Default: nextval\('accounts'\) · Identifier/,
  );
  assert.match(
    screen.getByRole("button", { name: "accounts.owner_id" }).title,
    /Nullable/,
  );
  assert.match(
    document.querySelector(".table-card")?.className ?? "",
    /is-selected/,
  );
  assert.equal(
    document
      .querySelector<HTMLElement>(".table-card")
      ?.style.getPropertyValue("--bs-body-bg"),
    "var(--bs-primary)",
  );
  for (const kind of ["view", "materialized view", "table"] as const) {
    view.rerender(
      h(
        ReactFlowProvider,
        null,
        h(TableCard, {
          ...props,
          selected: false,
          data: { table: { ...table, kind }, showIndexes: false },
        }),
      ),
    );
    assert.equal(screen.queryByText(/indexes/), null);
    fireEvent.click(screen.getByRole("button", { name: "accounts.id" }));
  }
  assert.equal(selected.length, 1);
});

test("canvas group captions avoid overlap and expose independent focus and expand controls", async () => {
  dimensions();
  const groups: GroupBounds[] = [
    {
      key: "first",
      label: "Content",
      count: 3,
      x: 0,
      y: 0,
      width: 340,
      height: 300,
      hidden: false,
    },
    {
      key: "second",
      label: "Accounts",
      count: 1,
      x: 0,
      y: 0,
      width: 340,
      height: 80,
      hidden: true,
    },
  ];
  const toggled: string[] = [],
    focused: GroupBounds[] = [];
  const props = {
    groups,
    onToggle: (key: string) => toggled.push(key),
    onFocus: (group: GroupBounds) => focused.push(group),
    focusedKey: "first",
  };
  const view = render(
    h(
      ReactFlowProvider,
      null,
      h(
        ReactFlow,
        { nodes: [], edges: [], style: { width: 800, height: 600 } },
        h(CanvasGroups, props),
      ),
    ),
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Focus Content group" }),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Collapse Content group" }),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Expand Accounts group" }),
  );
  assert.deepEqual(toggled, ["first", "second"]);
  assert.deepEqual(focused, [groups[0]]);
  assert.equal(
    screen.queryByRole("button", { name: "Focus Accounts group" }),
    null,
  );
  const headings = [
    ...document.querySelectorAll<HTMLElement>(".canvas-group-header"),
  ];
  assert.notEqual(headings[0]?.style.top, headings[1]?.style.top);
  view.rerender(
    h(
      ReactFlowProvider,
      null,
      h(
        ReactFlow,
        {
          nodes: [],
          edges: [],
          defaultViewport: { x: 0, y: 0, zoom: 0.1 },
          style: { width: 800, height: 600 },
        },
        h(CanvasGroups, { groups, noun: "items", onToggle: props.onToggle }),
      ),
    ),
  );
  await waitFor(() =>
    assert.ok(screen.getByRole("group", { name: "Content items group" })),
  );
});

test("relationship edges export routed anchors and fall back to a smooth connector when no route is available", async () => {
  dimensions();
  const key = richGraph().foreignKeys[0];
  assert.ok(key);
  const props: ComponentProps<typeof RelationshipEdge> = {
    id: "relationship",
    source: "2",
    target: "1",
    sourceX: 10,
    sourceY: 20,
    targetX: 300,
    targetY: 120,
    sourcePosition: Position.Right,
    targetPosition: Position.Left,
    markerEnd: "url(#arrow)",
    style: { opacity: 0.4 },
    data: {
      foreignKey: key,
      route: [
        { x: 100, y: 20 },
        { x: 100, y: 120 },
      ],
      label: {
        x: 100,
        y: 80,
        width: 90,
        height: 30,
        anchor: { x: 100, y: 60 },
      },
    },
  };
  const view = render(
    h(
      ReactFlowProvider,
      null,
      h(
        ReactFlow,
        { nodes: [], edges: [], style: { width: 800, height: 600 } },
        h("svg", null, h(RelationshipEdge, props)),
      ),
    ),
  );
  assert.match(
    document.querySelector(".react-flow__edge-path")?.getAttribute("d") ?? "",
    /^M10,20 L100,20/,
  );
  assert.equal(
    document.querySelector(".relationship-label-connector")?.getAttribute("d"),
    "M100,60 L100,80",
  );
  assert.equal(
    (await screen.findByText(key.name, { selector: "div.relationship-label" }))
      .style.opacity,
    "0.4",
  );
  const defaultStyle = { ...props };
  delete defaultStyle.style;
  view.rerender(
    h(
      ReactFlowProvider,
      null,
      h(
        ReactFlow,
        { nodes: [], edges: [], style: { width: 800, height: 600 } },
        h("svg", null, h(RelationshipEdge, defaultStyle)),
      ),
    ),
  );
  assert.equal(
    document.querySelector<HTMLElement>(".relationship-label")?.style.opacity,
    "1",
  );
  view.rerender(
    h(
      ReactFlowProvider,
      null,
      h(
        ReactFlow,
        { nodes: [], edges: [], style: { width: 800, height: 600 } },
        h(
          "svg",
          null,
          h(RelationshipEdge, {
            id: props.id,
            source: props.source,
            target: props.target,
            sourceX: 10,
            sourceY: 20,
            targetX: 300,
            targetY: 120,
            sourcePosition: Position.Right,
            targetPosition: Position.Left,
          }),
        ),
      ),
    ),
  );
  assert.equal(document.querySelector(".relationship-label-connector"), null);
  assert.ok(
    document.querySelector(".react-flow__edge-path")?.getAttribute("d"),
  );
});
