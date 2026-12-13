import { Login } from "../../../web/Login.js";
import { filterCatalog } from "../../../web/catalogVisibility.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { graphSchema } from "../../../shared/contracts/graph.js";
import { DatabaseTree } from "../../../web/DatabaseTree.js";
import { DatabaseProperties } from "../../../web/Properties.js";
import { resolveSelection, selectionKey } from "../../../web/selection.js";
import { fixture, table } from "../../support/fixtures.js";
import type { DatabaseGraph } from "../../../shared/contracts/graph.js";
const index = {
  id: "index-1",
  name: "accounts_name",
  definition: "CREATE INDEX accounts_name ON accounts(name)",
  unique: false,
  primary: false,
  method: "btree",
  columns: ["name"],
  predicate: null,
};
const constraint = {
  id: "constraint-1",
  name: "accounts_check",
  kind: "check" as const,
  columns: ["id"],
  definition: "CHECK (id > 0)",
  deferrable: false,
  initiallyDeferred: false,
  validated: true,
  referencedTableId: null,
};
const graph: DatabaseGraph = {
  ...fixture,
  tables: [
    { ...table("1", "accounts"), indexes: [index], constraints: [constraint] },
    {
      ...table("view-1", "account_names"),
      kind: "view",
      definition: "SELECT name FROM accounts",
    },
  ],
};
const grouping = { enabled: false, rules: [] };
const noop = () => {};
function tree(
  value: DatabaseGraph,
  selection: Parameters<typeof DatabaseTree>[0]["selection"] = {
    kind: "database",
  },
) {
  return renderToStaticMarkup(
    createElement(DatabaseTree, {
      graph: value,
      grouping,
      hiddenGroups: new Set<string>(),
      onToggleGroup: noop,
      schema: "",
      selection,
      onSelect: noop,
    }),
  );
}
test("shared catalog contract rejects invalid capabilities, writable mode and constraint kinds", () => {
  assert.equal(graphSchema.safeParse(graph).success, true);
  assert.equal(
    graphSchema.safeParse({
      ...graph,
      provider: { ...graph.provider, readOnly: false },
    }).success,
    false,
  );
  assert.equal(
    graphSchema.safeParse({
      ...graph,
      provider: {
        ...graph.provider,
        capabilities: { ...graph.provider.capabilities, indexes: "yes" },
      },
    }).success,
    false,
  );
  assert.equal(
    graphSchema.safeParse({
      ...graph,
      tables: [
        {
          ...graph.tables[0],
          constraints: [{ ...constraint, kind: "unknown" }],
        },
      ],
    }).success,
    false,
  );
});
test("tree separates views and exposes selectable indexes and constraints only when supported", () => {
  const markup = tree(graph, {
    kind: "index",
    tableId: "1",
    objectId: index.id,
  });
  assert.match(markup, /Views/);
  assert.match(markup, /account_names/);
  assert.match(markup, /accounts_name/);
  assert.match(markup, /Constraints/);
  const reduced = {
    ...graph,
    provider: {
      ...graph.provider,
      capabilities: {
        ...graph.provider.capabilities,
        views: false,
        materializedViews: false,
        indexes: false,
        constraints: [],
      },
    },
  };
  const supported = filterCatalog(reduced, true);
  assert.equal(supported.tables.length, 1);
  assert.equal(supported.tables[0]?.indexes.length, 0);
  assert.equal(supported.tables[0]?.constraints.length, 0);
  const hidden = tree(reduced, {
    kind: "index",
    tableId: "1",
    objectId: index.id,
  });
  assert.doesNotMatch(
    hidden,
    /account_names|accounts_name|Constraints|Materialized views/,
  );
});
test("selected objects survive refresh and fall back safely when removed or unsupported", () => {
  for (const kind of ["index", "constraint"] as const) {
    const selection = {
      kind,
      tableId: "1",
      objectId: kind === "index" ? index.id : constraint.id,
    };
    assert.deepEqual(resolveSelection(graph, selection), selection);
    assert.deepEqual(resolveSelection(fixture, selection), {
      kind: "table",
      tableId: "1",
    });
    assert.notEqual(
      selectionKey(selection),
      selectionKey({
        ...selection,
        kind: kind === "index" ? "constraint" : "index",
      }),
    );
  }
});
test("object property inspectors expose definitions and structured metadata read-only", () => {
  for (const [kind, objectId, title] of [
    ["index", index.id, "Index properties"],
    ["constraint", constraint.id, "Constraint properties"],
  ] as const) {
    const markup = renderToStaticMarkup(
      createElement(DatabaseProperties, {
        graph,
        grouping,
        selection: { kind, tableId: "1", objectId },
        onSelect: noop,
      }),
    );
    assert.match(markup, new RegExp(title));
    assert.match(markup, /readonly/i);
    assert.doesNotMatch(markup, /Save|Apply|Delete/);
  }
});

test("connection form offers the implemented adapter with an accessible label in both login contexts", () => {
  for (const connection of [undefined, fixture.connection]) {
    const markup = renderToStaticMarkup(
      createElement(Login, {
        defaultServer: "localhost",
        connection,
        busy: false,
        error: "",
        onLogin: async () => {},
      }),
    );
    assert.match(markup, /Adapter<.*select name="adapter"/s);
    assert.match(markup, /option value="postgresql" selected="">PostgreSQL/);
    assert.match(markup, /option value="mysql">MySQL \/ MariaDB/);
    assert.doesNotMatch(markup, /SQLite|SQL Server/);
  }
});

test("empty metadata panels share a visible empty-state marker, including capability-filtered constraints", () => {
  const emptyGraph = {
    ...fixture,
    foreignKeys: [],
    tables: [table("1", "empty_table")],
  };
  for (const value of [
    emptyGraph,
    {
      ...emptyGraph,
      provider: {
        ...emptyGraph.provider,
        capabilities: {
          ...emptyGraph.provider.capabilities,
          constraints: ["unique" as const],
        },
      },
      tables: [{ ...table("1", "empty_table"), constraints: [constraint] }],
    },
  ]) {
    const markup = renderToStaticMarkup(
      createElement(DatabaseProperties, {
        graph: value,
        grouping,
        selection: { kind: "table", tableId: "1" },
        onSelect: noop,
      }),
    );
    assert.equal((markup.match(/No items\./g) ?? []).length, 5);
    assert.match(markup, /aria-label="Editor"/);
    assert.match(markup, /accordion-flush/);
    assert.equal((markup.match(/accordion-item/g) ?? []).length, 5);
    assert.doesNotMatch(markup, /accounts_check/);
  }
});
