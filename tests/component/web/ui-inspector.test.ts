import "../../support/dom.js";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createElement as h } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Selection } from "../../../web/selection.js";
import { DatabaseProperties } from "../../../web/Properties.js";
import { CatalogObjectProperties } from "../../../web/CatalogObjectProperties.js";
import { richGraph } from "../../support/ui-fixtures.js";
import { table } from "../../support/fixtures.js";

afterEach(cleanup);
const grouping = { enabled: false, rules: [] };

test("table inspector actions select related tables, indexes, constraints and permission objects", () => {
  const graph = richGraph();
  const selected: Selection[] = [];
  const view = render(
    h(DatabaseProperties, {
      graph,
      grouping,
      selection: { kind: "table", tableId: "1" },
      onSelect: (selection) => selected.push(selection),
    }),
  );
  assert.equal(
    screen.getByLabelText<HTMLInputElement>("Name").value,
    "accounts",
  );
  for (const label of [
    "Relationships",
    "Permissions",
    "Indexes",
    "Constraints",
  ])
    fireEvent.click(screen.getByRole("button", { name: label }));
  fireEvent.click(screen.getByRole("button", { name: "orders" }));
  fireEvent.click(screen.getByRole("button", { name: "Inspect permissions" }));
  fireEvent.click(screen.getByRole("button", { name: "account_idx" }));
  fireEvent.click(screen.getByRole("button", { name: "id_positive" }));
  assert.deepEqual(selected, [
    { kind: "table", tableId: "2" },
    { kind: "permission", objectId: "object" },
    { kind: "index", tableId: "1", objectId: "idx" },
    { kind: "constraint", tableId: "1", objectId: "check" },
  ]);
  const key = graph.foreignKeys[0];
  assert.ok(key);
  graph.foreignKeys.push({
    ...key,
    id: "missing-target",
    source: "1",
    target: "gone",
  });
  view.rerender(
    h(DatabaseProperties, {
      graph,
      grouping,
      selection: { kind: "table", tableId: "1" },
      onSelect: (selection) => selected.push(selection),
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Unknown table" }));
  assert.equal(selected.length, 4);
});

test("column properties expose identity and generation metadata and restrict relationships and column permissions", () => {
  const graph = richGraph();
  const first = graph.tables[0],
    permission = graph.access.objects[0];
  assert.ok(first && permission);
  graph.access.objects.push(
    { ...permission, id: "id-access", column: "id" },
    { ...permission, id: "other-access", column: "absent" },
  );
  const id = first.columns[0];
  assert.ok(id);
  const selected: Selection[] = [];
  for (const [identity, expected] of [
    ["", "—"],
    ["a", "Always"],
    ["d", "By default"],
  ]) {
    assert.ok(identity !== undefined && expected !== undefined);
    id.identity = identity;
    id.generated = identity ? "id + 1" : "";
    id.comment = identity ? "Identity field" : null;
    const view = render(
      h(DatabaseProperties, {
        graph,
        grouping,
        selection: { kind: "column", tableId: "1", column: "id" },
        onSelect: (selection) => selected.push(selection),
      }),
    );
    assert.equal(
      screen.getByLabelText<HTMLInputElement>("Identity").value,
      expected,
    );
    assert.equal(
      screen.getByLabelText<HTMLTextAreaElement>("Comment").value,
      identity ? "Identity field" : "",
    );
    fireEvent.click(screen.getByRole("button", { name: "Permissions" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Inspect id permissions" }),
    );
    assert.equal(
      screen.queryByRole("button", { name: "Inspect absent permissions" }),
      null,
    );
    view.unmount();
  }
  assert.deepEqual(
    selected,
    Array.from({ length: 3 }, () => ({
      kind: "permission",
      objectId: "id-access",
    })),
  );
});

test("database, view, index and constraint inspectors retain read-only metadata and missing-selection fallbacks", () => {
  const graph = richGraph();
  graph.tables.push(
    { ...table("view", "account_view"), kind: "view" },
    {
      ...table("mv", "account_totals"),
      kind: "materialized view",
      definition: "SELECT count(*)",
    },
  );
  const cases: [Selection, string, string, string][] = [
    [
      { kind: "database" },
      "Database properties",
      "Database",
      graph.connection.database,
    ],
    [
      { kind: "table", tableId: "missing" },
      "Database properties",
      "Database",
      graph.connection.database,
    ],
    [
      { kind: "table", tableId: "view" },
      "View properties",
      "View definition",
      "Not available to this role",
    ],
    [
      { kind: "table", tableId: "mv" },
      "View properties",
      "View definition",
      "SELECT count(*)",
    ],
    [
      { kind: "index", tableId: "1", objectId: "idx" },
      "Index properties",
      "Predicate",
      "—",
    ],
    [
      { kind: "constraint", tableId: "1", objectId: "check" },
      "Constraint properties",
      "Definition",
      "CHECK (id > 0)",
    ],
  ];
  for (const [selection, title, label, expected] of cases) {
    const view = render(
      h(DatabaseProperties, {
        graph,
        grouping,
        selection,
        onSelect: () => assert.fail("read-only properties changed selection"),
      }),
    );
    assert.ok(screen.getByRole("button", { name: title }));
    const field = screen.getByLabelText<HTMLInputElement | HTMLTextAreaElement>(
      label,
    );
    assert.equal(field.value, expected);
    assert.equal(field.readOnly, true);
    view.unmount();
  }
  graph.provider.capabilities = {
    ...graph.provider.capabilities,
    indexes: false,
    constraints: [],
    dependencies: false,
    permissions: false,
    viewDefinitions: false,
  };
  render(
    h(DatabaseProperties, {
      graph,
      grouping,
      selection: { kind: "table", tableId: "view" },
      onSelect: () => {},
    }),
  );
  assert.equal(screen.queryByLabelText("View definition"), null);
  assert.equal(screen.queryByRole("button", { name: "Dependencies" }), null);
});

test("catalog-object inspection opens its associated table and handles missing definitions and objects", () => {
  const graph = richGraph();
  const selected: Selection[] = [];
  const view = render(
    h(DatabaseProperties, {
      graph,
      grouping,
      selection: { kind: "object", objectId: "policy" },
      onSelect: (selection) => selected.push(selection),
    }),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Open associated table" }),
  );
  assert.deepEqual(selected, [{ kind: "table", tableId: "1" }]);
  assert.equal(
    screen.getByLabelText<HTMLTextAreaElement>("Definition").value,
    "USING (true)",
  );
  view.rerender(
    h(CatalogObjectProperties, {
      graph,
      objectId: "absent",
      onSelect: () => {},
    }),
  );
  assert.equal(
    screen.getByLabelText<HTMLTextAreaElement>("Definition").value,
    "Definition is not available to this connection.",
  );
  assert.equal(
    screen.queryByRole("button", { name: "Open associated table" }),
    null,
  );
});

test("database inspector delegates access selections to the existing permission inspector", () => {
  render(
    h(DatabaseProperties, {
      graph: richGraph(),
      grouping,
      selection: { kind: "role", roleId: "reader" },
      onSelect: () => {},
    }),
  );
  assert.equal(screen.getByLabelText<HTMLInputElement>("Name").value, "reader");
});

test("source columns show only relationships that include the selected column", () => {
  const graph = richGraph();
  const orders = graph.tables.find((item) => item.id === "2");
  assert.ok(orders);
  const id = orders.columns[0];
  assert.ok(id);
  orders.columns.push({ ...id, name: "unrelated" });
  const view = render(
    h(DatabaseProperties, {
      graph,
      grouping,
      selection: { kind: "column", tableId: "2", column: "owner_id" },
      onSelect: () => {},
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Relationships" }));
  assert.ok(screen.getByRole("button", { name: "accounts" }));
  view.rerender(
    h(DatabaseProperties, {
      graph,
      grouping,
      selection: { kind: "column", tableId: "2", column: "unrelated" },
      onSelect: () => {},
    }),
  );
  assert.equal(screen.queryByRole("button", { name: "accounts" }), null);
});
