import { TestResizeObserver } from "../../support/dom.js";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createElement as h } from "react";
import type { ComponentProps } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { accessRoleNodeId } from "../../../web/accessCanvasTypes.js";
import { AccessCanvas } from "../../../web/AccessCanvas.js";
import type { AccessCanvasActions } from "../../../web/AccessCanvas.js";
import type { AccessCanvasState } from "../../../web/workspaces.js";
import type { Selection } from "../../../web/selection.js";
import { richGraph } from "../../support/ui-fixtures.js";

afterEach(cleanup);

test("access canvas exposes overview actions, selects objects and resets selection from its pane", async () => {
  const states: AccessCanvasState[] = [],
    selections: Selection[] = [];
  const registered: (AccessCanvasActions | null)[] = [];
  const onActions = (value: AccessCanvasActions | null) => {
    registered.push(value);
  };
  const props: ComponentProps<typeof AccessCanvas> = {
    graph: richGraph(),
    selection: { kind: "role", roleId: "reader" },
    schema: "",
    grouping: { enabled: false, rules: [] },
    orientation: "grid",
    hiddenGroups: new Set(),
    onToggleGroup: () => {},
    onlyUserPaths: false,
    onlyActivePaths: false,
    userId: "reader",
    onSelect: (selection) => selections.push(selection),
    grid: true,
    minimap: true,
    mode: "light",
    initialState: { positions: [] },
    onState: (state) => states.push(state),
    onActions,
  };
  const view = render(h(AccessCanvas, props));
  await waitFor(() => assert.ok(registered.at(-1)));
  act(() => TestResizeObserver.resize());
  await act(async () => {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
  });
  act(() => TestResizeObserver.resize());
  assert.match(
    document.querySelector(".access-canvas-context")?.textContent ?? "",
    /Solid highlight: active grants/,
  );
  const selectedNode = document.querySelector(".react-flow__node.selected");
  assert.ok(selectedNode);
  fireEvent.keyDown(selectedNode, { key: "Escape" });
  assert.deepEqual(selections.at(-1), { kind: "permissions" });
  const otherNode = screen.getByTestId(
    "rf__node-" + accessRoleNodeId("readers"),
  );
  const beforeKeyboard = selections.length;
  fireEvent.keyDown(otherNode, { key: "Enter" });
  assert.equal(selections.length, beforeKeyboard + 1);
  assert.deepEqual(selections.at(-1), { kind: "role", roleId: "readers" });
  const card = screen
    .getByTestId("rf__node-" + accessRoleNodeId("reader"))
    .querySelector(".access-card");
  assert.ok(card);
  const beforeClick = selections.length;
  fireEvent.click(card);
  assert.equal(selections.length, beforeClick + 1);
  assert.deepEqual(selections.at(-1), { kind: "role", roleId: "reader" });
  const pane = document.querySelector(".react-flow__pane");
  assert.ok(pane);
  fireEvent.click(pane);
  assert.deepEqual(selections.at(-1), { kind: "permissions" });
  const current = registered.at(-1);
  assert.ok(current);
  assert.match(current.svg(), /<svg/);
  act(() => {
    current.fit();
    current.layout();
  });
  await waitFor(() => assert.ok(states.length));
  assert.equal(states.at(-1)?.layoutVersion, 2);
  const refreshed = structuredClone(props.graph);
  const role = refreshed.access.roles[0];
  assert.ok(role);
  refreshed.access.roles.push({
    ...role,
    id: "new-role",
    name: "New role",
    usableRoleIds: [],
  });
  view.rerender(
    h(AccessCanvas, {
      ...props,
      graph: refreshed,
      selection: { kind: "permission", objectId: "object" },
    }),
  );
  act(() => TestResizeObserver.resize());
  view.rerender(
    h(AccessCanvas, {
      ...props,
      onlyUserPaths: true,
      onlyActivePaths: true,
      grid: false,
      minimap: false,
      mode: "dark",
    }),
  );
  assert.match(
    document.querySelector(".access-canvas-context")?.textContent ?? "",
    /Only confirmed active paths/,
  );
  view.unmount();
  assert.equal(registered.at(-1), null);
});

test("empty access canvases keep standalone actions usable and explain missing user paths", async () => {
  const graph = richGraph();
  graph.access = {
    ...graph.access,
    roles: [],
    memberships: [],
    grants: [],
    objects: [],
    effectivePrivileges: [],
  };
  const registered: (AccessCanvasActions | null)[] = [];
  const props: ComponentProps<typeof AccessCanvas> = {
    graph,
    selection: { kind: "permissions" },
    schema: "",
    grouping: { enabled: false, rules: [] },
    orientation: "grid",
    hiddenGroups: new Set(),
    onToggleGroup: () => {},
    onlyUserPaths: false,
    onlyActivePaths: false,
    userId: "missing",
    onSelect: () => {},
    grid: false,
    minimap: false,
    mode: "light",
    initialState: {
      layoutVersion: 2,
      layoutKey: "old",
      positions: [{ key: "gone", x: 1, y: 2 }],
      viewport: { x: 5, y: 10, zoom: 0.8 },
    },
    onState: () => {},
    onActions: (value) => registered.push(value),
  };
  const view = render(h(AccessCanvas, props));
  assert.ok(
    screen.getByText("No access metadata is visible for this connection."),
  );
  const actions = registered.at(-1);
  assert.ok(actions);
  act(() => {
    actions.fit();
    actions.layout();
  });
  assert.match(actions.svg(), /<svg/);
  view.rerender(
    h(AccessCanvas, { ...props, onlyUserPaths: true, onlyActivePaths: true }),
  );
  assert.ok(
    screen.getByText("Select a user in the tree to show their access paths."),
  );
  assert.match(
    document.querySelector(".access-canvas-context")?.textContent ?? "",
    /No active access paths/,
  );
  const incomplete = structuredClone(graph);
  incomplete.connection.adapter = "mysql";
  view.rerender(h(AccessCanvas, { ...props, graph: incomplete }));
  assert.match(
    document.querySelector(".access-canvas-context")?.textContent ?? "",
    /Metadata is incomplete/,
  );
  view.unmount();
  assert.equal(registered.at(-1), null);
});

test("access canvas group focus isolates paths and layout actions restore the overview", async () => {
  const graph = richGraph();
  const grouping = {
    enabled: true,
    rules: [{ prefix: "acc", label: "Accounts" }],
  };
  const toggled: string[] = [];
  const registered: (AccessCanvasActions | null)[] = [];
  const states: AccessCanvasState[] = [];
  const props: ComponentProps<typeof AccessCanvas> = {
    graph,
    selection: { kind: "permissions" },
    schema: "",
    grouping,
    orientation: "rows",
    hiddenGroups: new Set(),
    onToggleGroup: (key) => toggled.push(key),
    onlyUserPaths: false,
    onlyActivePaths: false,
    userId: "reader",
    onSelect: () => {},
    grid: false,
    minimap: false,
    mode: "light",
    initialState: {
      layoutVersion: 2,
      layoutKey: JSON.stringify([grouping, "rows", []]),
      positions: [],
      viewport: { x: 0, y: 0, zoom: 0.5 },
    },
    onState: (state) => states.push(state),
    onActions: (value) => registered.push(value),
  };
  const view = render(h(AccessCanvas, props));
  act(() => TestResizeObserver.resize());
  await act(async () => {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
  });
  const focus = screen.getByRole("button", { name: "Focus Accounts group" });
  fireEvent.click(focus);
  assert.match(
    document.querySelector(".access-canvas-context")?.textContent ?? "",
    /Group: Accounts/,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Collapse Accounts group" }),
  );
  assert.deepEqual(toggled, ["prefix:acc"]);
  const actions = registered.at(-1);
  assert.ok(actions);
  assert.match(actions.svg(), />Accounts</);
  const refreshed = structuredClone(graph);
  refreshed.access.objects = [];
  refreshed.access.grants = [];
  refreshed.access.effectivePrivileges = [];
  view.rerender(h(AccessCanvas, { ...props, graph: refreshed }));
  assert.equal(
    screen.queryByRole("button", { name: "Focus Accounts group" }),
    null,
  );
  assert.doesNotMatch(
    document.querySelector(".access-canvas-context")?.textContent ?? "",
    /Group: Accounts|undefined/,
  );
  const refreshedActions = registered.at(-1);
  assert.ok(refreshedActions);
  assert.match(refreshedActions.svg(), /<svg/);
  act(() => refreshedActions.fit());
  assert.doesNotMatch(
    document.querySelector(".access-canvas-context")?.textContent ?? "",
    /Group: Accounts/,
  );
  view.rerender(
    h(AccessCanvas, {
      ...props,
      grouping: { ...grouping, enabled: false },
      onlyUserPaths: true,
      onlyActivePaths: false,
    }),
  );
  assert.match(
    document.querySelector(".access-canvas-context")?.textContent ?? "",
    /Solid highlight/,
  );
  assert.ok(states.some((state) => state.positions.length > 0));
});

test("saved dense access layouts render displaced grant labels with their anchor connectors", async () => {
  const { accessCanvasModel } =
    await import("../../../web/accessCanvasModel.js");
  const graph = richGraph();
  const role = graph.access.roles[0],
    object = graph.access.objects[0],
    grant = graph.access.grants[0];
  assert.ok(role && object && grant);
  graph.access.roles = Array.from({ length: 8 }, (_, index) => ({
    ...role,
    id: "role" + index,
    name: "role" + index,
    usableRoleIds: ["role" + index],
  }));
  graph.access.effectiveRoleId = "role0";
  graph.access.memberships = [];
  graph.access.objects = Array.from({ length: 8 }, (_, index) => ({
    ...object,
    id: "schema" + index,
    name: "schema" + index,
    kind: "schema",
    schema: "schema" + index,
    tableId: null,
    ownerRoleId: "role0",
  }));
  graph.access.grants = graph.access.roles.flatMap((role) =>
    graph.access.objects.map((object) => ({
      ...grant,
      id: role.id + ":" + object.id,
      objectId: object.id,
      granteeId: role.id,
      grantorId: "role0",
      privilege: "USAGE",
    })),
  );
  const grouping = { enabled: false, rules: [] };
  const model = accessCanvasModel(graph, { kind: "permissions" }, "");
  const positions = model.nodes.map((node, index) => ({
    key: node.data.key,
    x: (index % 4) * 100,
    y: Math.floor(index / 4) * 100,
  }));
  const props: ComponentProps<typeof AccessCanvas> = {
    graph,
    selection: { kind: "permissions" },
    schema: "",
    grouping,
    orientation: "grid",
    hiddenGroups: new Set(),
    onToggleGroup: () => {},
    onlyUserPaths: false,
    onlyActivePaths: false,
    userId: "role0",
    onSelect: () => {},
    grid: false,
    minimap: false,
    mode: "light",
    initialState: {
      layoutVersion: 2,
      layoutKey: JSON.stringify([grouping, "grid", []]),
      positions,
      viewport: { x: 100, y: 100, zoom: 0.5 },
    },
    onState: () => {},
    onActions: () => {},
  };
  render(h(AccessCanvas, props));
  act(() => TestResizeObserver.resize());
  await act(async () => {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
  });
  act(() => TestResizeObserver.resize());
  await waitFor(() =>
    assert.ok(document.querySelector(".relationship-label-connector")),
  );
  assert.ok(document.querySelector(".access-edge-label"));
});
