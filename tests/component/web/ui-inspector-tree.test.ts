import "../../support/dom.js";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createElement as h } from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import type { Selection } from "../../../web/selection.js";
import type { TreeState } from "../../../web/workspaces.js";
import { DatabaseTree } from "../../../web/DatabaseTree.js";
import { richGraph } from "../../support/ui-fixtures.js";

afterEach(cleanup);
const grouping = {
  enabled: true,
  rules: [{ prefix: "acc", label: "Accounts" }],
};
function row(title: string) {
  return (
    screen
      .getAllByRole("treeitem")
      .find((element) => element.title === title) ??
    assert.fail("Missing tree row: " + title)
  );
}

test("tree folders expand independently of canvas visibility and table icons open data without changing selection", () => {
  const graph = richGraph();
  const toggles: string[] = [],
    opened: string[] = [],
    selected: Selection[] = [],
    states: TreeState[] = [];
  const props = {
    graph,
    grouping,
    hiddenGroups: new Set<string>(),
    onToggleGroup: (key: string) => toggles.push(key),
    schema: "",
    selection: { kind: "database" as const },
    onSelect: (selection: Selection) => selected.push(selection),
    onOpenTable: (id: string) => opened.push(id),
    onStateChange: (state: TreeState) => states.push(state),
  };
  const view = render(h(DatabaseTree, props));
  fireEvent.click(row("Accounts"));
  assert.equal(
    screen.queryByRole("button", { name: "Open accounts table tab" }),
    null,
  );
  assert.deepEqual(toggles, []);
  fireEvent.click(screen.getByRole("button", { name: "Expand Accounts" }));
  fireEvent.click(screen.getByRole("button", { name: "Hide Accounts group" }));
  assert.deepEqual(toggles, ["prefix:acc"]);
  const open = screen.getAllByRole("button", {
    name: "Open accounts table tab",
  })[0];
  assert.ok(open);
  fireEvent.keyDown(open, { key: "Enter" });
  fireEvent.click(open);
  assert.deepEqual(opened, ["1"]);
  assert.deepEqual(selected, []);
  fireEvent.click(row("public.accounts"));
  assert.deepEqual(selected, [{ kind: "table", tableId: "1" }]);
  assert.equal(row("public.accounts").getAttribute("aria-expanded"), "true");
  assert.ok(states.at(-1)?.expanded.includes("1"));
  view.rerender(
    h(DatabaseTree, { ...props, hiddenGroups: new Set(["prefix:acc"]) }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Show Accounts group" }));
  assert.deepEqual(toggles, ["prefix:acc", "prefix:acc"]);
});

test("tree search, type filtering and keyboard navigation retain focus while changing visible rows", () => {
  const selected: Selection[] = [],
    states: TreeState[] = [];
  const view = render(
    h(DatabaseTree, {
      graph: richGraph(),
      grouping,
      hiddenGroups: new Set<string>(),
      onToggleGroup: () => {},
      schema: "",
      selection: { kind: "database" },
      onSelect: (selection) => selected.push(selection),
      onStateChange: (state) => states.push(state),
      initialState: {
        query: "",
        closedSections: [],
        expanded: [],
        searchCollapsed: [],
        type: "all",
      },
    }),
  );
  const root = row("Tables");
  fireEvent.click(screen.getByRole("button", { name: "Collapse Tables" }));
  fireEvent.click(screen.getByRole("button", { name: "Expand Tables" }));
  const accountToggle = within(row("public.accounts")).getByRole("button", {
    name: "Expand accounts",
  });
  fireEvent.click(accountToggle);
  fireEvent.click(
    within(row("public.accounts")).getByRole("button", {
      name: "Collapse accounts",
    }),
  );
  fireEvent.keyDown(row("Accounts"), { key: " " });
  fireEvent.keyDown(row("Accounts"), { key: "Enter" });
  fireEvent.keyDown(root, { key: "Unrelated" });
  fireEvent.keyDown(root, { key: "ArrowDown" });
  assert.equal(document.activeElement, row("Accounts"));
  fireEvent.keyDown(row("Accounts"), { key: "End" });
  assert.equal(document.activeElement, screen.getAllByRole("treeitem").at(-1));
  fireEvent.keyDown(document.activeElement ?? root, { key: "Home" });
  assert.equal(document.activeElement, root);
  fireEvent.keyDown(root, { key: " " });
  assert.deepEqual(selected, [{ kind: "database" }]);
  fireEvent.keyDown(row("public.accounts"), { key: "Enter" });
  assert.deepEqual(selected.at(-1), { kind: "table", tableId: "1" });
  fireEvent.change(screen.getByRole("searchbox"), {
    target: { value: "account" },
  });
  assert.equal(row("public.accounts").getAttribute("aria-expanded"), "true");
  fireEvent.click(
    screen.getAllByRole("button", {
      name: "Collapse accounts",
    })[0] ?? assert.fail("missing accounts disclosure"),
  );
  assert.ok(states.at(-1)?.searchCollapsed.includes("1"));
  fireEvent.click(
    screen.getAllByRole("button", {
      name: "Expand accounts",
    })[0] ?? assert.fail("missing accounts disclosure"),
  );
  assert.equal(states.at(-1)?.searchCollapsed.includes("1"), false);
  fireEvent.click(
    within(row("Accounts")).getByRole("button", {
      name: "Collapse Accounts",
    }),
  );
  assert.ok(
    states.at(-1)?.searchCollapsed.includes("database:group:prefix:acc"),
  );
  fireEvent.click(
    within(row("Accounts")).getByRole("button", {
      name: "Expand Accounts",
    }),
  );
  fireEvent.change(screen.getByRole("combobox", { name: "Object type" }), {
    target: { value: "index" },
  });
  assert.ok(screen.getByText("account_idx"));
  assert.equal(screen.queryByText("owner_id"), null);
  fireEvent.change(screen.getByRole("searchbox"), {
    target: { value: "no-such-object" },
  });
  assert.ok(screen.getByText("No matching database objects."));
  view.unmount();
});
