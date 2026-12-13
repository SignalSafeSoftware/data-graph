import { TestResizeObserver } from "../../support/dom.js";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createElement as h } from "react";
import type { ComponentProps } from "react";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { AccessCanvas } from "../../../web/AccessCanvas.js";
import { accessCanvasModel } from "../../../web/accessCanvasModel.js";
import type { AccessCanvasState } from "../../../web/workspaces.js";
import { richGraph } from "../../support/ui-fixtures.js";

afterEach(cleanup);

function props(
  graph: ReturnType<typeof richGraph>,
  states: AccessCanvasState[],
): ComponentProps<typeof AccessCanvas> {
  return {
    graph,
    selection: { kind: "permissions" },
    schema: "",
    grouping: { enabled: false, rules: [] },
    orientation: "grid",
    hiddenGroups: new Set(),
    onToggleGroup: () => {},
    onlyUserPaths: false,
    onlyActivePaths: false,
    userId: "reader",
    onSelect: () => {},
    grid: false,
    minimap: false,
    mode: "light",
    initialState: { positions: [] },
    onState: (state) => states.push(state),
    onActions: () => {},
  };
}

async function measuredFrame() {
  act(() => TestResizeObserver.resize());
  await act(async () => {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
  });
  act(() => TestResizeObserver.resize());
}

test("MySQL access canvas reports missing or partial grant metadata until a complete snapshot arrives", async () => {
  const graph = richGraph();
  graph.connection.adapter = "mysql";
  graph.provider.engine = "mysql";
  const value = props(graph, []);
  const view = render(h(AccessCanvas, value));
  assert.ok(screen.getByText(/Metadata is incomplete/));
  await measuredFrame();
  const partial = structuredClone(graph);
  partial.access.mysqlAnalysis = {
    engine: "mysql",
    grantsComplete: false,
    membershipsComplete: true,
    defaultsComplete: true,
    defaults: [],
    activateAllOnLogin: false,
    mandatoryRoleIds: [],
    restrictionsComplete: true,
    restrictions: [],
  };
  view.rerender(h(AccessCanvas, { ...value, graph: partial }));
  assert.ok(screen.getByText(/Metadata is incomplete/));
  const complete = structuredClone(partial);
  assert.ok(complete.access.mysqlAnalysis);
  complete.access.mysqlAnalysis.grantsComplete = true;
  view.rerender(h(AccessCanvas, { ...value, graph: complete }));
  await waitFor(() =>
    assert.ok(screen.queryByText(/Metadata is incomplete/) === null),
  );
  assert.ok(screen.getByText(/Solid highlight: active grants/));
});

test("access metadata refresh retains saved card positions while adding new principals and permission scopes", async () => {
  const graph = richGraph();
  const states: AccessCanvasState[] = [];
  const value = props(graph, states);
  const positions = accessCanvasModel(graph, value.selection).nodes.map(
    (node, index) => ({ key: node.data.key, x: 100 + index * 400, y: 80 }),
  );
  const initialState: AccessCanvasState = {
    layoutVersion: 2,
    layoutKey: JSON.stringify([value.grouping, value.orientation, []]),
    positions,
    viewport: { x: 0, y: 0, zoom: 0.3 },
  };
  const savedProps = { ...value, initialState };
  const view = render(h(AccessCanvas, savedProps));
  await measuredFrame();
  await waitFor(() =>
    assert.equal(states.at(-1)?.positions.length, positions.length),
  );
  const refreshed = structuredClone(graph);
  const role = refreshed.access.roles[0];
  const object = refreshed.access.objects[0];
  assert.ok(role);
  assert.ok(object);
  refreshed.access.roles.push({
    ...role,
    id: "new-principal",
    name: "new-principal",
    usableRoleIds: ["new-principal"],
  });
  refreshed.access.objects.push({
    ...object,
    id: "new-scope",
    name: "new-scope",
    kind: "schema",
    tableId: null,
    column: null,
  });
  refreshed.capturedAt = "2026-12-10T01:00:00.000Z";
  view.rerender(h(AccessCanvas, { ...savedProps, graph: refreshed }));
  await measuredFrame();
  await waitFor(() =>
    assert.equal(states.at(-1)?.positions.length, positions.length + 2),
  );
  const updated = states.at(-1);
  assert.ok(updated);
  const byKey = new Map(updated.positions.map((point) => [point.key, point]));
  for (const original of positions)
    assert.deepEqual(byKey.get(original.key), original);
  const newKeys = new Set(
    updated.positions
      .filter((point) => !positions.some((old) => old.key === point.key))
      .map((point) => point.key),
  );
  assert.equal(newKeys.size, 2);
  assert.ok(newKeys.has(JSON.stringify(["principal", "new-principal"])));
  assert.ok(
    newKeys.has(
      JSON.stringify(["permission", "schema", "public", "new-scope", null]),
    ),
  );
  assert.ok(
    updated.positions.every(
      (point) => Number.isFinite(point.x) && Number.isFinite(point.y),
    ),
  );
});
