import "../../support/dom.js";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createElement } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { richGraph, workspaceState } from "../../support/ui-fixtures.js";
import {
  connectionKey,
  emptyLibrary,
  writeLibrary,
  LIBRARY_KEY,
} from "../../../web/workspaces.js";
import { fixture } from "../../support/fixtures.js";
const { Explorer } = await import("../../../web/Explorer.js");
const { AppearanceProvider } = await import("../../../web/Appearance.js");
async function click(element: Element) {
  await act(async () => {
    fireEvent.click(element);
  });
}
afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});

test("workspace selects tree objects, shares standard tabs and invokes connection actions", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      columns: ["id", "owner_id"],
      rows: [["4", "2"]],
      offset: 0,
      limit: 25,
      hasMore: false,
      truncated: false,
    }),
  );
  const calls: string[] = [];
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  t.after(() => {
    cleanup();
    client.clear();
  });
  render(
    createElement(
      AppearanceProvider,
      null,
      createElement(Explorer, {
        queryClient: client,
        graph: fixture,
        busy: false,
        error: "",
        onRefresh: () => calls.push("refresh"),
        onLogout: () => calls.push("logout"),
        onChangeDatabase: () => calls.push("database"),
      }),
    ),
  );
  const tree = screen.getByRole("tree", { name: "Database objects" });
  await click(within(tree).getByText("orders", { exact: true }));
  await waitFor(() =>
    assert.ok(screen.getByLabelText("Table properties", { exact: true })),
  );
  await click(screen.getByRole("button", { name: "Open orders table tab" }));
  await waitFor(() =>
    assert.equal(
      screen.getByRole("tab", { name: /orders/ }).getAttribute("aria-selected"),
      "true",
    ),
  );
  await click(screen.getByRole("tab", { name: "SQL" }));
  assert.equal(
    screen.getByRole("tab", { name: /orders/ }).getAttribute("aria-selected"),
    "false",
  );
  await click(screen.getByRole("tab", { name: "Source" }));
  assert.ok(
    screen
      .getByLabelText("Schema JSON source")
      .textContent?.includes("graph_test"),
  );
  await click(
    screen.getByRole("button", { name: "Back in selection history" }),
  );
  await click(
    screen.getByRole("button", { name: "Forward in selection history" }),
  );
  await click(screen.getByRole("button", { name: "Change database" }));
  await click(
    screen.getAllByRole("button", { name: "Refresh" })[0] ?? document.body,
  );
  await click(screen.getByRole("button", { name: "Disconnect" }));
  assert.deepEqual(calls, ["database", "refresh", "logout"]);
  client.clear();
});

test("layout controls keep grouping, schemas, focus and exports consistent", async (t) => {
  const downloads: string[] = [];
  t.mock.method(
    HTMLAnchorElement.prototype,
    "click",
    function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    },
  );
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 404 }),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  t.after(() => {
    cleanup();
    client.clear();
  });
  render(
    createElement(
      AppearanceProvider,
      null,
      createElement(Explorer, {
        queryClient: client,
        graph: fixture,
        busy: false,
        error: "",
        onRefresh: () => {},
        onLogout: () => {},
        onChangeDatabase: () => {},
      }),
    ),
  );
  const submenu = async (section: string) => {
    await click(screen.getByRole("button", { name: "Layout" }));
    await click(await screen.findByRole("menuitem", { name: section }));
  };
  const choice = async (section: string, label: string, radio = false) => {
    await submenu(section);
    await click(
      screen.getByRole(radio ? "menuitemradio" : "menuitemcheckbox", {
        name: label,
      }),
    );
  };
  await choice("Canvas", "Show grid");
  assert.equal(document.querySelectorAll(".react-flow__background").length, 0);
  await choice("Canvas", "Show minimap");
  assert.equal(document.querySelectorAll(".react-flow__minimap").length, 0);
  await choice("Canvas", "Color tables by prefix");
  await choice("Canvas", "Group tables by prefix");
  await choice("Canvas", "Group tables by prefix");
  for (const label of [
    "Tables in rows · groups stacked",
    "Tables in columns · groups side by side",
    "Compact group grid",
  ])
    await choice("Group orientation", label, true);
  await choice("Schema", "reporting", true);
  await choice("Schema", "All schemas", true);
  await choice("Canvas", "Show archive and migration tables");
  await submenu("Groups");
  await click(screen.getByRole("button", { name: "Collapse all groups" }));
  await submenu("Groups");
  await click(screen.getByRole("button", { name: "Expand all groups" }));
  await submenu("Graph");
  await click(screen.getByRole("button", { name: "Auto layout" }));
  await submenu("Graph");
  await click(screen.getByRole("button", { name: "Fit all" }));
  await click(screen.getByRole("button", { name: "Layout" }));
  await click(screen.getByText("Focused diagrams", { exact: true }));
  const focused = await screen.findByRole("dialog");
  const closeFocused = focused.querySelector<HTMLButtonElement>(
    'button[aria-label="Close"]',
  );
  assert.ok(closeFocused);
  await click(closeFocused);
  assert.equal(focused.classList.contains("show"), false);
  // Asset imports omit CSS in JSDOM, so deliver the browser's exit-transition event.
  await act(async () => fireEvent.transitionEnd(focused));
  await waitFor(() => assert.equal(focused.isConnected, false));
  await click(screen.getByRole("button", { name: "Layout" }));
  await click(screen.getByText("Focused diagrams", { exact: true }));
  await screen.findByRole("dialog");
  await click(screen.getByRole("button", { name: "Show all tables" }));
  await screen.findByText("Showing all tables.");
  for (const label of [
    "Export JSON",
    "Export SVG",
    "Export SQL definitions",
    "Export documentation",
  ]) {
    await click(screen.getByRole("button", { name: "Export" }));
    await click(screen.getByRole("button", { name: label }));
    await screen.findByText("Export prepared.");
  }
  assert.deepEqual(downloads, [
    "database-schema.json",
    "database-diagram.svg",
    "database-schema.sql",
    "database-schema.md",
  ]);
  await click(screen.getByRole("button", { name: "Export" }));
  await click(screen.getByRole("button", { name: "Export PDF" }));
  await screen.findByText("The export font could not be loaded.");
  await click(screen.getByRole("tab", { name: "Tools" }));
  for (const value of [
    "Compare",
    "Insights",
    "Workspaces",
    "Access analysis",
    "Dependencies",
  ])
    fireEvent.change(screen.getByLabelText("Tool"), { target: { value } });
  assert.ok(screen.getByText("Dependencies and impact"));
});

test("workspace restores selection history, reuses referenced-row tabs and restores saved views", async (t) => {
  const graph = richGraph();
  const identity = connectionKey(graph.connection);
  const saved = workspaceState();
  saved.positions = [
    { key: JSON.stringify(["public", "accounts"]), x: 20, y: 40 },
  ];
  writeLibrary(localStorage, {
    ...emptyLibrary(),
    workspaces: [
      {
        id: "auto:" + identity,
        name: "Last session",
        connectionKey: identity,
        state: saved,
      },
      {
        id: "saved",
        name: "Known view",
        connectionKey: identity,
        state: {
          ...saved,
          selection: { kind: "column", tableId: "1", column: "id" },
        },
      },
    ],
  });
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      columns: ["id", "owner_id"],
      rows: [["4", "2"]],
      offset: 0,
      limit: 25,
      hasMore: false,
      truncated: false,
    }),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  t.after(() => {
    cleanup();
    client.clear();
  });
  render(
    createElement(
      AppearanceProvider,
      null,
      createElement(Explorer, {
        queryClient: client,
        graph,
        busy: false,
        error: "",
        onRefresh: () => {},
        onLogout: () => {},
        onChangeDatabase: () => {},
      }),
    ),
  );
  await click(screen.getByRole("button", { name: "Open orders table tab" }));
  await click(screen.getByRole("button", { name: "Show data" }));
  const link = await screen.findByRole("link", { name: "2" });
  await click(link);
  const referenced = await screen.findByRole("tab", {
    name: /accounts \[2, 4\]/,
  });
  assert.equal(referenced.getAttribute("aria-selected"), "true");
  await click(screen.getByRole("tab", { name: /^orders/ }));
  await click(await screen.findByRole("link", { name: "2" }));
  assert.equal(
    screen.getAllByRole("tab", { name: /accounts \[2, 4\]/ }).length,
    1,
  );
  await click(
    screen.getByRole("button", { name: /Close accounts \[2, 4\] table/ }),
  );
  assert.equal(
    screen.getByRole("tab", { name: "Canvas" }).getAttribute("aria-selected"),
    "true",
  );
  await click(screen.getByRole("button", { name: /Close orders table/ }));
  assert.equal(screen.getAllByRole("tab").length, 5);
  await click(screen.getByRole("button", { name: "Tools" }));
  await click(screen.getByRole("button", { name: "Workspaces" }));
  const row = screen.getByText("Known view").closest(".tool-list-row");
  assert.ok(row instanceof HTMLElement);
  await click(within(row).getByRole("button", { name: "Restore" }));
  await screen.findByText("Workspace restored.");
  assert.equal(
    screen.getByLabelText<HTMLInputElement>("Name", { exact: true }).value,
    "id",
  );
  const workspace = screen.getByRole("main", { name: "Database editor" });
  fireEvent.keyDown(workspace, { key: "ArrowLeft", altKey: true });
  fireEvent.keyDown(workspace, { key: "ArrowRight", altKey: true });
  fireEvent.keyDown(workspace, { key: "Enter", altKey: true });
  fireEvent.keyDown(document.body, { key: "ArrowLeft", altKey: true });
  await waitFor(() => assert.ok(localStorage.getItem(LIBRARY_KEY)), {
    timeout: 2000,
  });
});

test("access workspace menus keep role context, access options and exported overview in sync", async (t) => {
  const graph = richGraph();
  const identity = connectionKey(graph.connection);
  const saved = {
    ...workspaceState(),
    canvasMode: "access" as const,
    selection: { kind: "role" as const, roleId: "reader" },
  };
  writeLibrary(localStorage, {
    ...emptyLibrary(),
    workspaces: [
      {
        id: "auto:" + identity,
        name: "Last session",
        connectionKey: identity,
        state: saved,
      },
    ],
  });
  t.mock.method(HTMLAnchorElement.prototype, "click", () => {});
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  t.after(() => {
    cleanup();
    client.clear();
  });
  render(
    createElement(
      AppearanceProvider,
      null,
      createElement(Explorer, {
        queryClient: client,
        graph,
        busy: false,
        error: "Read failed",
        onRefresh: () => {},
        onLogout: () => {},
        onChangeDatabase: () => {},
      }),
    ),
  );
  assert.ok(screen.getByText("Read failed"));
  const submenu = async (section: string) => {
    await click(screen.getByRole("button", { name: "Layout" }));
    await click(await screen.findByRole("menuitem", { name: section }));
  };
  for (const label of [
    "Selected user's access paths only",
    "Active access paths only",
  ]) {
    await submenu("Canvas");
    await click(screen.getByRole("menuitemcheckbox", { name: label }));
  }
  await submenu("Graph");
  await click(screen.getByRole("button", { name: "Auto layout" }));
  await submenu("Graph");
  await click(screen.getByRole("button", { name: "Fit all" }));
  await click(screen.getByRole("button", { name: "Export" }));
  assert.equal(
    screen
      .getByRole("button", { name: "Export PDF" })
      .getAttribute("aria-disabled"),
    "true",
  );
  await click(screen.getByRole("button", { name: "Export SVG" }));
  await screen.findByText("Export prepared.");
  await click(screen.getByRole("tab", { name: "SQL" }));
  assert.equal(document.querySelector(".access-canvas-context"), null);
  await click(screen.getByRole("button", { name: "Export" }));
  await click(screen.getByRole("button", { name: "Export SVG" }));
  await screen.findByText("Export prepared.");
  await click(screen.getByRole("tab", { name: "Canvas" }));
  await submenu("Canvas");
  await click(
    screen.getByRole("menuitemradio", { name: "Tables and relationships" }),
  );
  await submenu("Canvas");
  await click(
    screen.getByRole("menuitemradio", { name: "Users, roles and permissions" }),
  );
});
