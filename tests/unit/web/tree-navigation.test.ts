import { test } from "node:test";
import assert from "node:assert/strict";
import {
  focusedTreeKey,
  treeKeyboardTarget,
} from "../../../web/graphTreeModel.js";
import type { TreeRow } from "../../../web/graphTreeModel.js";

function row(
  key: string,
  parent: string | null = null,
  controls: { expanded?: boolean; toggle?: () => void } = {},
): TreeRow {
  return {
    key,
    label: key,
    parent,
    level: parent ? 2 : 1,
    icon: "table",
    ...controls,
  };
}

test("tree focus stays on a visible row while selection changes, and recovers when filtering removes it", () => {
  const rows = [
    row("tables"),
    row("accounts", "tables"),
    row("orders", "tables"),
  ];
  assert.equal(focusedTreeKey(rows, "accounts", "orders"), "accounts");
  assert.equal(focusedTreeKey(rows, "filtered-out", "orders"), "orders");
  assert.equal(focusedTreeKey(rows, "filtered-out", "also-missing"), "tables");
  assert.equal(focusedTreeKey([], "accounts", "orders"), "database");
});

test("vertical tree navigation follows visible row order without wrapping at boundaries", () => {
  const first = row("tables"),
    child = row("accounts", "tables"),
    last = row("roles");
  const rows = [first, child, last];
  assert.equal(treeKeyboardTarget("ArrowDown", first, 0, rows), child);
  assert.equal(treeKeyboardTarget("ArrowDown", child, 1, rows), last);
  assert.equal(treeKeyboardTarget("ArrowDown", last, 2, rows), undefined);
  assert.equal(treeKeyboardTarget("ArrowUp", first, 0, rows), undefined);
  assert.equal(treeKeyboardTarget("ArrowUp", child, 1, rows), first);
  assert.equal(treeKeyboardTarget("Home", last, 2, rows), first);
  assert.equal(treeKeyboardTarget("End", first, 0, rows), last);
  assert.deepEqual(rows, [first, child, last]);
});

test("right arrow expands a closed tree row before navigating to its visible child", () => {
  let toggles = 0;
  const parent = row("tables", null, {
    expanded: false,
    toggle: () => {
      toggles++;
    },
  });
  const sibling = row("roles");
  assert.equal(
    treeKeyboardTarget("ArrowRight", parent, 0, [parent, sibling]),
    undefined,
  );
  assert.equal(toggles, 1);
  parent.expanded = true;
  const child = row("accounts", parent.key);
  assert.equal(
    treeKeyboardTarget("ArrowRight", parent, 0, [parent, child, sibling]),
    child,
  );
  assert.equal(toggles, 1);
  assert.equal(
    treeKeyboardTarget("ArrowRight", parent, 0, [parent, sibling]),
    undefined,
  );
  assert.equal(
    treeKeyboardTarget("ArrowRight", sibling, 1, [parent, sibling]),
    undefined,
  );
  assert.equal(toggles, 1);
});

test("left arrow collapses expanded rows and otherwise returns to a visible parent", () => {
  let toggles = 0;
  const parent = row("tables", null, {
    expanded: true,
    toggle: () => {
      toggles++;
    },
  });
  const child = row("accounts", parent.key, { expanded: false });
  const column = row("name", child.key);
  const rows = [parent, child, column];
  assert.equal(treeKeyboardTarget("ArrowLeft", parent, 0, rows), undefined);
  assert.equal(toggles, 1);
  assert.equal(treeKeyboardTarget("ArrowLeft", child, 1, rows), parent);
  assert.equal(treeKeyboardTarget("ArrowLeft", column, 2, rows), child);
  parent.expanded = false;
  assert.equal(treeKeyboardTarget("ArrowLeft", parent, 0, rows), undefined);
  assert.equal(treeKeyboardTarget("ArrowLeft", column, 0, [column]), undefined);
  assert.equal(toggles, 1);
});

test("activation and unrelated keys leave navigation and expansion to the tree component", () => {
  let toggles = 0;
  const parent = row("tables", null, {
    expanded: false,
    toggle: () => {
      toggles++;
    },
  });
  const rows = [parent, row("accounts", parent.key)];
  for (const key of ["Enter", " ", "Tab", "Escape", "a"]) {
    assert.equal(treeKeyboardTarget(key, parent, 0, rows), undefined);
  }
  assert.equal(toggles, 0);
  assert.equal(parent.expanded, false);
});
