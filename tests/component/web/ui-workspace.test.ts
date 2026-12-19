import "../../support/dom.js";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { afterEach, test } from "node:test";
import type { TestContext } from "node:test";
import { createElement as h } from "react";
import type { ComponentProps } from "react";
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
import type { DatabaseGraph } from "../../../shared/contracts/graph.js";
import type { Library } from "../../../web/workspaces.js";
import { richGraph, workspaceState } from "../../support/ui-fixtures.js";
import {
  connectionKey,
  emptyLibrary,
  readLibrary,
  writeLibrary,
} from "../../../web/workspaces.js";
import { relationKey } from "../../../web/catalog.js";
import { selectionKey } from "../../../web/selection.js";
const { Explorer } = await import("../../../web/Explorer.js");
const { AppearanceProvider } = await import("../../../web/Appearance.js");

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});
async function click(element: Element) {
  await act(async () => {
    fireEvent.click(element);
  });
}
function mount(
  context: TestContext,
  graph: DatabaseGraph,
  state = workspaceState(),
  busy = false,
  savedWorkspaces: Library["workspaces"] = [],
) {
  const identity = connectionKey(graph.connection);
  writeLibrary(localStorage, {
    ...emptyLibrary(),
    workspaces: [
      {
        id: "auto:" + identity,
        name: "Last session",
        connectionKey: identity,
        state,
      },
      ...savedWorkspaces,
    ],
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  context.after(() => {
    cleanup();
    client.clear();
  });
  const props: ComponentProps<typeof Explorer> = {
    graph,
    queryClient: client,
    busy,
    error: "",
    onRefresh: () => {},
    onLogout: () => {},
    onChangeDatabase: () => {},
  };
  const element = (value: ComponentProps<typeof Explorer>) =>
    h(AppearanceProvider, null, h(Explorer, value));
  const view = render(element(props));
  return {
    props,
    view,
    rerender: (graph: DatabaseGraph) =>
      view.rerender(element({ ...props, graph })),
  };
}
function treeRow(title: string) {
  return (
    within(screen.getByRole("tree", { name: "Database objects" }))
      .getAllByRole("treeitem")
      .find((element) => element.title === title) ??
    assert.fail("Missing tree item: " + title)
  );
}
async function menu(section: string) {
  await click(screen.getByRole("button", { name: "Layout" }));
  await click(await screen.findByRole("menuitem", { name: section }));
}

test("workspace breadcrumbs follow catalog and permission selections and return to their table or database", async (context) => {
  const graph = richGraph();
  const state = workspaceState();
  state.tree.expanded = [
    "1",
    selectionKey({ kind: "table", tableId: "1" }) + ":index",
    selectionKey({ kind: "table", tableId: "1" }) + ":constraint",
    "objects:policy",
  ];
  mount(context, graph, state);
  const breadcrumb = screen.getByRole("navigation", {
    name: "Database selection",
  });
  for (const [name, heading] of [
    ["account_idx", "Index properties"],
    ["id_positive", "Constraint properties"],
    ["accounts.reader_policy", "Object properties"],
    ["reader", "User properties"],
    ["readers", "Role properties"],
  ]) {
    assert.ok(name && heading);
    const tree = screen.getByRole("tree", { name: "Database objects" });
    await click(within(tree).getByText(name, { exact: true }));
    assert.ok(screen.getByRole("button", { name: heading }));
    assert.equal(
      within(breadcrumb)
        .getByRole("button", {
          name:
            name === "accounts.reader_policy"
              ? "public.accounts.reader_policy"
              : name,
        })
        .getAttribute("aria-current"),
      "location",
    );
    await click(
      within(breadcrumb).getByRole("button", {
        name: graph.connection.database,
      }),
    );
    assert.ok(screen.getByRole("button", { name: "Database properties" }));
  }
  await click(
    within(screen.getByRole("tree")).getByText("Permissions", { exact: true }),
  );
  assert.equal(
    within(breadcrumb)
      .getByRole("button", { name: "Permissions" })
      .getAttribute("aria-current"),
    "location",
  );
  const permission = within(screen.getByRole("tree"))
    .getAllByRole("treeitem")
    .find(
      (element) =>
        element.dataset.kind === "permission" &&
        element.textContent?.includes("accounts"),
    );
  assert.ok(permission);
  await click(permission);
  assert.equal(
    within(breadcrumb)
      .getByRole("button", { name: "accounts" })
      .getAttribute("aria-current"),
    "location",
  );
  await click(within(breadcrumb).getByRole("button", { name: "accounts" }));
  assert.equal(
    screen.getByLabelText<HTMLInputElement>("Name").value,
    "accounts",
  );
  await click(
    within(breadcrumb).getByRole("button", { name: graph.connection.database }),
  );
  await click(treeRow("public.accounts"));
  await click(
    within(screen.getByRole("tree")).getByText("id", { exact: true }),
  );
  assert.equal(
    within(breadcrumb)
      .getByRole("button", { name: "id" })
      .getAttribute("aria-current"),
    "location",
  );
  await click(within(breadcrumb).getByRole("button", { name: "accounts" }));
  assert.ok(screen.getByRole("button", { name: "Table properties" }));
});

test("choosing relationships reveals collapsed groups and expands focused diagrams across schemas", async (context) => {
  // Exercise real persistence without letting viewport animation restart its debounce.
  const schedule = globalThis.setTimeout;
  context.mock.method(
    globalThis,
    "setTimeout",
    (...[callback, delay, ...args]: Parameters<typeof setTimeout>) =>
      schedule(callback, delay === 750 ? 0 : delay, ...args),
  );
  const graph = richGraph();
  const state = workspaceState();
  state.grouping = {
    enabled: true,
    rules: [{ prefix: "acc", label: "Accounts" }],
  };
  state.hiddenGroups = ["prefix:acc"];
  state.schema = "reporting";
  state.selection = { kind: "table", tableId: "1" };
  state.focusKeys = [relationKey("reporting", "accounts")];
  const mounted = mount(context, graph, state);
  await click(screen.getByRole("button", { name: "Relationships" }));
  await click(screen.getByRole("button", { name: "Other tables / orders" }));
  assert.equal(screen.getByLabelText<HTMLInputElement>("Name").value, "orders");
  await click(screen.getByRole("button", { name: "Accounts / ounts" }));
  assert.equal(
    screen.getByLabelText<HTMLInputElement>("Name").value,
    "accounts",
  );
  assert.equal(
    screen.queryByRole("button", { name: "Show Accounts group" }),
    null,
  );
  await menu("Graph");
  await click(screen.getByRole("button", { name: "Neighborhood" }));
  assert.ok(document.querySelector('.table-card[aria-label="public.orders"]'));
  await click(treeRow("Accounts"));
  assert.equal(
    screen.queryByRole("button", { name: "Open accounts table tab" }),
    null,
  );
  assert.equal(
    document
      .querySelector('.canvas-group[aria-label="Accounts table group"]')
      ?.classList.contains("is-hidden"),
    false,
  );
  await click(screen.getByRole("button", { name: "Hide Accounts group" }));
  assert.ok(screen.getByRole("button", { name: "Database properties" }));
  assert.equal(
    document
      .querySelector('.canvas-group[aria-label="Accounts table group"]')
      ?.classList.contains("is-hidden"),
    true,
  );
  await click(screen.getByRole("button", { name: "Expand Accounts group" }));
  await click(screen.getByRole("button", { name: "Focus Accounts group" }));
  assert.equal(
    screen
      .getByRole("button", { name: "Focus Accounts group" })
      .getAttribute("aria-pressed"),
    "true",
  );
  await waitFor(
    () => {
      const saved = readLibrary(localStorage).workspaces.find(
        (item) => item.id === "auto:" + connectionKey(graph.connection),
      );
      assert.ok(saved);
      assert.equal(saved.state.schema, "");
      assert.equal(saved.state.neighbors, false);
      assert.deepEqual(saved.state.hiddenGroups, []);
      assert.deepEqual(
        new Set(saved.state.focusKeys),
        new Set([
          relationKey("reporting", "accounts"),
          relationKey("public", "orders"),
          relationKey("public", "accounts"),
        ]),
      );
    },
    { timeout: 3000 },
  );
  mounted.rerender({ ...graph, tables: [], foreignKeys: [] });
  await waitFor(() => {
    assert.equal(document.querySelectorAll(".table-card").length, 0);
    assert.equal(
      screen.queryByRole("button", { name: "Focus Accounts group" }),
      null,
    );
    assert.ok(screen.getByText("No visible relations"));
  });
});

test("workspace PDF exports download a valid artifact and report unexpected failures without losing the workspace", async (context) => {
  const font = new Uint8Array(
    await readFile(
      new URL(
        "../../../node_modules/@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff",
        import.meta.url,
      ),
    ),
  );
  let fail = false;
  context.mock.method(globalThis, "fetch", async () => {
    if (fail) throw "unavailable";
    return new Response(font);
  });
  const downloads: string[] = [];
  context.mock.method(
    HTMLAnchorElement.prototype,
    "click",
    function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    },
  );
  mount(context, richGraph());
  await click(screen.getByRole("button", { name: "Export" }));
  await click(screen.getByRole("button", { name: "Export PDF" }));
  await screen.findByText("Export prepared.");
  assert.deepEqual(downloads, ["database-diagram.pdf"]);
  fail = true;
  await click(screen.getByRole("button", { name: "Export" }));
  await click(screen.getByRole("button", { name: "Export PDF" }));
  await screen.findByText("Export failed.");
  assert.equal(
    screen.getByRole<HTMLButtonElement>("button", { name: "Export" }).disabled,
    false,
  );
  assert.ok(screen.getByRole("main", { name: "Database editor" }));
});

test("empty catalog refresh removes stale table tabs and keeps connection actions disabled while refreshing", async (context) => {
  const graph = richGraph();
  const mounted = mount(context, graph, workspaceState(), true);
  assert.equal(
    screen.getByRole<HTMLButtonElement>("button", { name: "Change database" })
      .disabled,
    true,
  );
  assert.equal(
    screen.getByRole<HTMLButtonElement>("button", { name: "Disconnect" })
      .disabled,
    true,
  );
  await click(screen.getByRole("button", { name: "Open orders table tab" }));
  assert.equal(
    screen.getByRole("tab", { name: /^orders/ }).getAttribute("aria-selected"),
    "true",
  );
  mounted.rerender({ ...graph, tables: [], foreignKeys: [] });
  assert.equal(screen.queryByRole("tab", { name: /^orders/ }), null);
  assert.equal(
    screen.getByRole("tab", { name: "Canvas" }).getAttribute("aria-selected"),
    "true",
  );
  assert.ok(screen.getByText("No visible relations"));
  assert.equal(screen.getByLabelText<HTMLInputElement>("Relations").value, "0");
});

test("workspace applies group settings through its existing editor component", async (context) => {
  const graph = richGraph();
  const state = workspaceState();
  state.grouping = {
    enabled: true,
    rules: [{ prefix: "acc", label: "Accounts" }],
  };
  mount(context, graph, state);
  await click(screen.getByRole("tab", { name: "Settings" }));
  const name = await screen.findByRole("textbox", {
    name: "Group name for Accounts",
  });
  fireEvent.change(name, { target: { value: "Account records" } });
  fireEvent.blur(name);
  await click(screen.getByRole("button", { name: "Apply groups" }));
  await screen.findByText("Groups saved for this database in this browser.");
  await click(screen.getByRole("tab", { name: "Canvas" }));
  assert.ok(
    screen.getByRole("button", { name: "Focus Account records group" }),
  );
  await menu("Theme");
  await click(screen.getByRole("menuitemradio", { name: "Flatly" }));
  assert.deepEqual(
    JSON.parse(localStorage.getItem("database-graph.appearance.v1") ?? "null"),
    { theme: "Flatly", mode: "light" },
  );
});

test("workspace applies a selected focused diagram with direct neighbors and persists that view", async (context) => {
  const graph = richGraph();
  mount(context, graph);
  await click(screen.getByRole("button", { name: "Layout" }));
  await click(screen.getByText("Focused diagrams", { exact: true }));
  const dialog = await screen.findByRole("dialog");
  await click(
    within(dialog).getByRole("button", { name: "Clear table selection" }),
  );
  await click(
    await within(dialog).findByRole("checkbox", { name: "Select orders" }),
  );
  await click(
    within(dialog).getByRole("checkbox", { name: "Include direct neighbors" }),
  );
  await click(
    within(dialog).getByRole("button", { name: "Apply table selection" }),
  );
  await screen.findByText("Focused diagram: 1 selected tables.");
  await waitFor(() => assert.equal(screen.queryAllByRole("dialog").length, 0));
  await waitFor(
    () => {
      const saved = readLibrary(localStorage).workspaces.find(
        (item) => item.id === "auto:" + connectionKey(graph.connection),
      );
      assert.ok(saved);
      assert.deepEqual(saved.state.focusKeys, [
        relationKey("public", "orders"),
      ]);
      assert.equal(saved.state.focusNeighbors, true);
    },
    { timeout: 3000 },
  );
});

test("saved access filters can be cleared after their selected user disappears", async (context) => {
  const state = workspaceState();
  state.canvasMode = "access";
  state.accessUserId = "removed-user";
  state.onlyUserAccessPaths = true;
  state.onlyActiveAccessPaths = true;
  mount(context, richGraph(), state);
  for (const name of [
    "Selected user's access paths only",
    "Active access paths only",
  ]) {
    await menu("Canvas");
    const choice = screen.getByRole<HTMLButtonElement>("menuitemcheckbox", {
      name,
    });
    assert.equal(choice.getAttribute("aria-checked"), "true");
    assert.notEqual(choice.getAttribute("aria-disabled"), "true");
    await click(choice);
    await menu("Canvas");
    const cleared = screen.getByRole<HTMLButtonElement>("menuitemcheckbox", {
      name,
    });
    assert.equal(cleared.getAttribute("aria-checked"), "false");
    assert.equal(cleared.getAttribute("aria-disabled"), "true");
    await click(screen.getByRole("button", { name: "Layout" }));
  }
  await waitFor(
    () => {
      const saved = readLibrary(localStorage).workspaces.find((item) =>
        item.id.startsWith("auto:"),
      );
      assert.ok(saved);
      assert.equal(saved.state.onlyUserAccessPaths, false);
      assert.equal(saved.state.onlyActiveAccessPaths, false);
    },
    { timeout: 3000 },
  );
});

test("restoring a saved role view infers its access user when that preference is absent", async (context) => {
  const graph = richGraph();
  const identity = connectionKey(graph.connection);
  mount(context, graph, workspaceState(), false, [
    {
      id: "legacy-role",
      name: "Legacy role view",
      connectionKey: identity,
      state: {
        ...workspaceState(),
        canvasMode: "access",
        selection: { kind: "role", roleId: "reader" },
      },
    },
  ]);
  await click(screen.getByRole("button", { name: "Tools" }));
  await click(screen.getByRole("button", { name: "Workspaces" }));
  const row = screen.getByText("Legacy role view").closest(".tool-list-row");
  assert.ok(row instanceof HTMLElement);
  await click(within(row).getByRole("button", { name: "Restore" }));
  await screen.findByText("Workspace restored.");
  await waitFor(
    () => {
      const restored = readLibrary(localStorage).workspaces.find(
        (item) => item.id === "auto:" + identity,
      );
      assert.ok(restored);
      assert.equal(restored.state.accessUserId, "reader");
      assert.equal(restored.state.canvasMode, "access");
      assert.deepEqual(restored.state.selection, {
        kind: "role",
        roleId: "reader",
      });
    },
    { timeout: 3000 },
  );
});
