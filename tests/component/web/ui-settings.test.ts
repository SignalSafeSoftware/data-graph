import { dom } from "../../support/dom.js";
import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { createElement as h, useState } from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { GroupingSettings } from "../../../web/GroupingSettings.js";
import { DiagramTables } from "../../../web/DiagramTables.js";
import { WorkspaceView } from "../../../web/WorkspaceView.js";
import { FocusedDiagramView } from "../../../web/FocusedDiagramView.js";
import { emptyLibrary } from "../../../web/workspaces.js";
import type { Library, WorkspaceState } from "../../../web/workspaces.js";
import type { Grouping } from "../../../web/grouping.js";
import { fixture } from "../../support/fixtures.js";
const { AppearanceProvider, useAppearance, loadTheme, THEMES } =
  await import("../../../web/Appearance.js");
const clients: QueryClient[] = [];
const originalStorage = Object.getOwnPropertyDescriptor(
  globalThis,
  "localStorage",
);
const originalCreateURL = URL.createObjectURL;
const originalRevokeURL = URL.revokeObjectURL;
const originalClick = dom.window.HTMLAnchorElement.prototype.click;
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((client) => client.clear());
  if (originalStorage)
    Object.defineProperty(globalThis, "localStorage", originalStorage);
  localStorage.clear();
  URL.createObjectURL = originalCreateURL;
  URL.revokeObjectURL = originalRevokeURL;
  dom.window.HTMLAnchorElement.prototype.click = originalClick;
});
function client() {
  const value = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  clients.push(value);
  return value;
}
const scope = { application: "tests", user: "reader", company: "database" };
const grouping: Grouping = {
  enabled: true,
  colorTables: true,
  rules: [
    { label: "App", prefix: "app_" },
    {
      label: "Audit",
      prefix: "audit_",
      enabled: false,
      background: "info",
      foreground: "dark",
    },
  ],
};
const state: WorkspaceState = {
  grouping,
  hiddenGroups: [],
  schema: "",
  showAuxiliary: false,
  neighbors: false,
  grid: true,
  minimap: true,
  groupOrientation: "grid",
  selection: { kind: "database" },
  positions: [],
  viewport: { x: 0, y: 0, zoom: 1 },
  focusKeys: [],
  focusNeighbors: false,
  tree: {
    query: "",
    closedSections: [],
    expanded: [],
    searchCollapsed: [],
    type: "all",
  },
};

test("appearance restores saved settings, switches all themes and persists changes despite storage failures", async () => {
  // Resolve real CSS modules before timing asynchronous palette application.
  await Promise.all(THEMES.map(loadTheme));
  localStorage.setItem(
    "database-graph.appearance.v1",
    JSON.stringify({ theme: "Flatly", mode: "dark" }),
  );
  function Controls() {
    const appearance = useAppearance();
    return h(
      "div",
      null,
      h("output", null, appearance.theme + ":" + appearance.mode),
      ...(["Sandstone", "Slate", "Flatly"] as const).map((theme) =>
        h(
          "button",
          { key: theme, onClick: () => appearance.setTheme(theme) },
          theme,
        ),
      ),
      h("button", { onClick: () => appearance.setMode("light") }, "Light"),
    );
  }
  const view = render(h(AppearanceProvider, null, h(Controls)));
  assert.equal(screen.getByRole("status").textContent, "Flatly:dark");
  await waitFor(() =>
    assert.equal(document.documentElement.dataset.bsTheme, "dark"),
  );
  fireEvent.click(screen.getByRole("button", { name: "Sandstone" }));
  await waitFor(() =>
    assert.ok(document.querySelector('style[data-site-theme="Sandstone"]')),
  );
  fireEvent.click(screen.getByRole("button", { name: "Slate" }));
  await waitFor(() =>
    assert.ok(document.querySelector('style[data-site-theme="Slate"]')),
  );
  assert.match(
    localStorage.getItem("database-graph.appearance.v1") ?? "",
    /Slate/,
  );
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get: () => {
      throw new Error("Denied");
    },
  });
  fireEvent.click(screen.getByRole("button", { name: "Light" }));
  fireEvent.click(screen.getByRole("button", { name: "Flatly" }));
  assert.equal(screen.getByRole("status").textContent, "Flatly:light");
  view.unmount();
  render(h(AppearanceProvider, null, h(Controls)));
  assert.equal(screen.getByRole("status").textContent, "Sandstone:light");
  cleanup();
  if (originalStorage)
    Object.defineProperty(globalThis, "localStorage", originalStorage);
  localStorage.clear();
  render(h(AppearanceProvider, null, h(Controls)));
  assert.equal(screen.getByRole("status").textContent, "Sandstone:light");
  cleanup();
  assert.throws(() => render(h(Controls)), /Appearance provider is required/);
});

test("group settings edit local drafts, validate prefixes and preserve enabled and color choices on apply", async () => {
  const applied: Grouping[] = [];
  let persist = true;
  render(
    h(GroupingSettings, {
      value: grouping,
      defaults: {
        ...grouping,
        rules: [{ label: "Default", prefix: "default_" }],
      },
      queryClient: client(),
      scope,
      active: true,
      onApply: (value) => {
        applied.push(value);
        return persist;
      },
    }),
  );
  const prefix = await screen.findByRole("textbox", { name: "Prefix for App" });
  fireEvent.change(prefix, { target: { value: "" } });
  fireEvent.blur(prefix);
  fireEvent.click(screen.getByRole("button", { name: "Apply groups" }));
  assert.match(
    screen.getByText(/Enter a name and a unique/).textContent ?? "",
    /unique/,
  );
  const repaired = screen.getByRole("textbox", { name: "Prefix for App" });
  fireEvent.change(repaired, { target: { value: "content_" } });
  fireEvent.blur(repaired);
  fireEvent.change(
    screen.getByRole("combobox", { name: "Background color for App" }),
    { target: { value: "primary" } },
  );
  fireEvent.change(
    screen.getByRole("combobox", { name: "Foreground color for App" }),
    { target: { value: "light" } },
  );
  fireEvent.click(screen.getByRole("checkbox", { name: "Enable App group" }));
  fireEvent.click(screen.getByRole("button", { name: "Apply groups" }));
  assert.match(screen.getByText(/Groups saved/).textContent ?? "", /saved/);
  assert.deepEqual(applied.at(-1)?.rules[0], {
    label: "App",
    prefix: "content_",
    enabled: false,
    background: "primary",
    foreground: "light",
  });
  fireEvent.click(
    screen.getByRole("checkbox", { name: "Enable all groups on this page" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Apply groups" }));
  assert.equal(
    applied.at(-1)?.rules.every((rule) => rule.enabled),
    true,
  );
  fireEvent.click(screen.getByRole("button", { name: "Add group" }));
  const name = await screen.findByRole("textbox", {
    name: "Group name for new group",
  });
  fireEvent.change(name, { target: { value: "Temporary" } });
  fireEvent.blur(name);
  fireEvent.click(
    await screen.findByRole("button", { name: "Remove Temporary group" }),
  );
  assert.equal(
    screen.queryByRole("textbox", { name: "Group name for Temporary" }),
    null,
  );
  fireEvent.click(screen.getByRole("button", { name: "Reset groups" }));
  await screen.findByRole("textbox", { name: "Prefix for Default" });
  persist = false;
  fireEvent.click(screen.getByRole("button", { name: "Apply groups" }));
  assert.match(
    screen.getByText(/Groups applied for this session/).textContent ?? "",
    /unavailable/,
  );
});

test("diagram table selection combines and clears page selections without dropping off-page keys", async () => {
  function DiagramHarness() {
    const [selected, setSelected] = useState(["retained"]);
    return h(DiagramTables, {
      graph: fixture,
      queryClient: client(),
      selected,
      onChange: setSelected,
    });
  }
  render(h(DiagramHarness));
  const all = await screen.findByRole<HTMLInputElement>("checkbox", {
    name: "Select all tables on this page",
  });
  assert.equal(all.checked, false);
  fireEvent.click(all);
  assert.ok(await screen.findByText("Tables (4 selected)"));
  fireEvent.click(
    screen.getByRole("checkbox", { name: "Select all tables on this page" }),
  );
  assert.ok(await screen.findByText("Tables (1 selected)"));
  fireEvent.click(screen.getByRole("button", { name: "Select all tables" }));
  assert.ok(await screen.findByText("Tables (3 selected)"));
  fireEvent.click(
    screen.getAllByRole("checkbox", { name: "Select accounts" })[0] ??
      assert.fail("missing account row"),
  );
  assert.ok(await screen.findByText("Tables (2 selected)"));
  fireEvent.click(
    screen.getByRole("button", { name: "Clear table selection" }),
  );
  assert.ok(await screen.findByText("Tables (0 selected)"));
  assert.equal(
    screen.getByRole<HTMLButtonElement>("button", {
      name: "Clear table selection",
    }).disabled,
    true,
  );
});

test("workspace saves trim names, retain drafts on storage failure, restore and remove only the chosen workspace", () => {
  let library: Library = {
    ...emptyLibrary(),
    workspaces: [
      { id: "saved", name: "Saved", connectionKey: "same", state },
      { id: "other", name: "Other", connectionKey: "elsewhere", state },
    ],
  };
  const restored: WorkspaceState[] = [];
  let writable = false;
  const update = (change: (value: Library) => Library) => {
    if (!writable) return false;
    library = change(library);
    return true;
  };
  const view = render(
    h(WorkspaceView, {
      library,
      identity: "same",
      state,
      update,
      onLoad: (value) => restored.push(value),
    }),
  );
  assert.equal(screen.queryByText("Other"), null);
  const input = screen.getByRole<HTMLInputElement>("textbox", {
    name: "Workspace name",
  });
  assert.equal(
    screen.getByRole<HTMLButtonElement>("button", { name: "Save workspace" })
      .disabled,
    true,
  );
  fireEvent.change(input, { target: { value: "  New view  " } });
  fireEvent.click(screen.getByRole("button", { name: "Save workspace" }));
  assert.equal(input.value, "  New view  ");
  writable = true;
  fireEvent.click(screen.getByRole("button", { name: "Save workspace" }));
  assert.equal(input.value, "");
  assert.equal(library.workspaces.at(-1)?.name, "New view");
  fireEvent.click(screen.getByRole("button", { name: "Restore" }));
  assert.deepEqual(restored, [state]);
  fireEvent.click(screen.getByRole("button", { name: "Remove" }));
  assert.deepEqual(
    library.workspaces.map((item) => item.id),
    ["other", library.workspaces.at(-1)?.id],
  );
  const downloads: string[] = [];
  URL.createObjectURL = () => "blob:workspace";
  URL.revokeObjectURL = (url) => downloads.push(url);
  dom.window.HTMLAnchorElement.prototype.click = function () {
    downloads.push(this.download);
  };
  fireEvent.click(
    screen.getByRole("button", { name: "Export current workspace" }),
  );
  assert.equal(downloads[0], "database-workspace.json");
  view.unmount();
});

test("focused diagrams apply selected tables, retain failed save drafts and open saved filters", async () => {
  let library: Library = {
    ...emptyLibrary(),
    diagrams: [
      {
        id: "diagram",
        name: "Single",
        connectionKey: "same",
        keys: ["public.accounts"],
        neighbors: true,
      },
      {
        id: "else",
        name: "Hidden",
        connectionKey: "elsewhere",
        keys: [],
        neighbors: false,
      },
    ],
  };
  const applied: { keys: string[]; neighbors: boolean }[] = [];
  let writable = false;
  const props = {
    graph: fixture,
    queryClient: client(),
    library,
    identity: "same",
    state,
    update: (change: (value: Library) => Library) => {
      if (!writable) return false;
      library = change(library);
      return true;
    },
    onDiagram: (keys: string[], neighbors: boolean) =>
      applied.push({ keys, neighbors }),
  };
  render(h(FocusedDiagramView, props));
  assert.equal(screen.queryByText(/Hidden/), null);
  fireEvent.click(
    screen.getByRole("checkbox", { name: "Include direct neighbors" }),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Apply table selection" }),
  );
  assert.equal(applied.at(-1)?.keys.length, 3);
  assert.equal(applied.at(-1)?.neighbors, true);
  fireEvent.change(screen.getByRole("textbox", { name: "Diagram name" }), {
    target: { value: "  Favorites  " },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save diagram" }));
  assert.equal(
    screen.getByRole<HTMLInputElement>("textbox", { name: "Diagram name" })
      .value,
    "  Favorites  ",
  );
  writable = true;
  fireEvent.click(screen.getByRole("button", { name: "Save diagram" }));
  assert.equal(library.diagrams.at(-1)?.name, "Favorites");
  assert.equal(
    screen.getByRole<HTMLInputElement>("textbox", { name: "Diagram name" })
      .value,
    "",
  );
  fireEvent.click(screen.getByRole("button", { name: "Show all tables" }));
  assert.deepEqual(applied.at(-1), { keys: [], neighbors: false });
  fireEvent.click(screen.getByRole("button", { name: "Open diagram" }));
  assert.deepEqual(applied.at(-1), {
    keys: ["public.accounts"],
    neighbors: true,
  });
  fireEvent.click(screen.getByRole("button", { name: "Remove diagram" }));
  assert.equal(
    library.diagrams.some((item) => item.id === "diagram"),
    false,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Clear table selection" }),
  );
  assert.equal(
    screen.getByRole<HTMLButtonElement>("button", {
      name: "Apply table selection",
    }).disabled,
    true,
  );
  cleanup();
  render(
    h(FocusedDiagramView, {
      ...props,
      state: { ...state, focusKeys: ["public.accounts"], focusNeighbors: true },
    }),
  );
  assert.equal(
    screen.getByRole<HTMLInputElement>("checkbox", {
      name: "Include direct neighbors",
    }).checked,
    true,
  );
});

test("group page selection leaves later pages enabled", async () => {
  const value = {
    ...grouping,
    rules: Array.from({ length: 30 }, (_, index) => ({
      label: "Group " + index,
      prefix: "group" + index + "_",
    })),
  };
  const applied: Grouping[] = [];
  render(
    h(GroupingSettings, {
      value,
      defaults: value,
      queryClient: client(),
      scope,
      active: true,
      onApply: (next) => {
        applied.push(next);
        return true;
      },
    }),
  );
  fireEvent.click(
    await screen.findByRole("checkbox", {
      name: "Enable all groups on this page",
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Apply groups" }));
  const rules = applied.at(-1)?.rules;
  assert.ok(rules);
  assert.equal(rules.filter((rule) => rule.enabled === false).length, 25);
  assert.equal(rules.filter((rule) => rule.enabled === undefined).length, 5);
});
