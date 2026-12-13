import { TestResizeObserver } from "../../support/dom.js";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createElement as h } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { richGraph, workspaceState } from "../../support/ui-fixtures.js";
import {
  connectionKey,
  emptyLibrary,
  writeLibrary,
} from "../../../web/workspaces.js";
import { relationKey } from "../../../web/catalog.js";
const { Explorer } = await import("../../../web/Explorer.js");
const { AppearanceProvider } = await import("../../../web/Appearance.js");

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});

test("workspace canvas selection, keyboard deselection and column clicks update inspectors and minimap colors", async (context) => {
  const graph = richGraph();
  const identity = connectionKey(graph.connection);
  const state = workspaceState();
  state.minimap = true;
  state.grid = false;
  state.viewport = { x: 0, y: 0, zoom: 0.75 };
  state.positions = [
    { key: relationKey("public", "accounts"), x: 20, y: 40 },
    { key: relationKey("public", "orders"), x: 400, y: 40 },
    { key: relationKey("reporting", "accounts"), x: 20, y: 300 },
  ];
  writeLibrary(localStorage, {
    ...emptyLibrary(),
    workspaces: [
      {
        id: "auto:" + identity,
        connectionKey: identity,
        name: "Last session",
        state,
      },
    ],
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  context.after(() => {
    cleanup();
    client.clear();
  });
  render(
    h(
      AppearanceProvider,
      null,
      h(Explorer, {
        graph,
        queryClient: client,
        busy: false,
        error: "",
        onRefresh: () => {},
        onLogout: () => {},
        onChangeDatabase: () => {},
      }),
    ),
  );
  act(() => TestResizeObserver.resize());
  await act(async () => {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
  });
  act(() => TestResizeObserver.resize());
  const accounts = screen.getByTestId("rf__node-1");
  const orders = screen.getByTestId("rf__node-2");
  const miniMap = document.querySelector(".react-flow__minimap");
  assert.ok(miniMap);
  const colors = () =>
    [
      ...miniMap.querySelectorAll<SVGRectElement>(".react-flow__minimap-node"),
    ].map((node) => node.style.fill);
  assert.ok(colors().includes("var(--bs-secondary-color)"));
  await act(async () => {
    fireEvent.keyDown(accounts, { key: "Enter" });
  });
  const inspector = () => within(screen.getByLabelText("Properties inspector"));
  assert.equal(
    inspector().getByLabelText<HTMLInputElement>("Name").value,
    "accounts",
  );
  assert.equal(accounts.classList.contains("selected"), true);
  assert.ok(colors().includes("var(--bs-primary-text-emphasis)"));
  await act(async () => {
    fireEvent.click(
      within(accounts).getByRole("button", { name: "accounts.id" }),
    );
  });
  assert.ok(inspector().getByRole("button", { name: "Column properties" }));
  assert.equal(
    inspector().getByLabelText<HTMLInputElement>("Name").value,
    "id",
  );
  await act(async () => {
    fireEvent.keyDown(accounts, { key: "Escape" });
  });
  assert.ok(inspector().getByRole("button", { name: "Database properties" }));
  assert.equal(accounts.classList.contains("selected"), false);
  await act(async () => {
    fireEvent.click(
      orders.querySelector(".table-heading") ??
        assert.fail("missing orders heading"),
    );
  });
  assert.equal(
    inspector().getByLabelText<HTMLInputElement>("Name").value,
    "orders",
  );
  assert.equal(orders.classList.contains("selected"), true);
  await act(async () => {
    fireEvent.keyDown(accounts, { key: "Enter" });
  });
  assert.equal(
    inspector().getByLabelText<HTMLInputElement>("Name").value,
    "accounts",
  );
  await act(async () => {
    fireEvent.click(
      document.querySelector(".react-flow__pane") ??
        assert.fail("missing canvas pane"),
    );
  });
  assert.ok(inspector().getByRole("button", { name: "Database properties" }));
  assert.equal(colors().includes("var(--bs-primary-text-emphasis)"), false);
  const tree = screen.getByRole("tree", { name: "Database objects" });
  const publicAccounts = within(tree)
    .getAllByRole("treeitem")
    .find((row) => row.title === "public.accounts");
  assert.ok(publicAccounts);
  const open = within(publicAccounts).getByRole("button", {
    name: "Open accounts table tab",
  });
  await act(async () => {
    fireEvent.click(open);
  });
  await act(async () => {
    fireEvent.click(open);
  });
  assert.equal(screen.getAllByRole("tab", { name: /^accounts/ }).length, 1);
  assert.equal(
    screen
      .getByRole("tab", { name: /^accounts/ })
      .getAttribute("aria-selected"),
    "true",
  );
});
