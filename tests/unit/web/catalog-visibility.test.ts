import { test } from "node:test";

import assert from "node:assert/strict";
import { filterAccess, roleName } from "../../../web/access.js";

import {
  filterCatalog,
  visibleTables,
} from "../../../web/catalogVisibility.js";

import { richGraph } from "../../support/ui-fixtures.js";

import { fixture } from "../../support/fixtures.js";

test("access filtering drops foreign relations and archive scopes while retaining unscoped objects", () => {
  const graph = richGraph();
  const base = graph.access.objects[0];
  assert.ok(base);
  graph.access.objects.push(
    { ...base, id: "archive", tableId: null, schema: "old_archive" },
    { ...base, id: "scope", tableId: null, schema: null },
    { ...base, id: "unseen", tableId: "missing", schema: "public" },
  );
  assert.equal(roleName(graph, "missing"), "Unknown role");
  const filtered = filterAccess(graph, new Set(["1"]), false);
  assert.deepEqual(
    filtered.objects.map((object) => object.id),
    ["object", "scope"],
  );
  assert.equal(
    filterAccess(graph, new Set(["1", "missing"]), true),
    graph.access,
  );
});

test("catalog capability filtering hides unsupported metadata, view types and dangling health entries", () => {
  const graph = richGraph();
  const first = graph.tables[0];
  assert.ok(first);
  first.definition = "SELECT 1";
  graph.tables.push(
    { ...first, id: "view", name: "view", kind: "view" },
    {
      ...first,
      id: "materialized",
      name: "materialized",
      kind: "materialized view",
    },
  );
  const policy = graph.objects[0];
  assert.ok(policy);
  graph.objects.push({
    ...policy,
    id: "archived-policy",
    schema: "archive",
    tableId: null,
  });
  graph.provider.capabilities.views = false;
  graph.provider.capabilities.materializedViews = false;
  graph.provider.capabilities.indexes = false;
  graph.provider.capabilities.viewDefinitions = false;
  graph.provider.capabilities.constraints = [];
  const hidden = filterCatalog(graph, true);
  assert.equal(
    hidden.tables.some((table) => table.kind !== "table"),
    false,
  );
  assert.equal(hidden.tables[0]?.definition, null);
  assert.deepEqual(hidden.tables[0]?.indexes, []);
  assert.deepEqual(hidden.tables[0]?.constraints, []);
  assert.equal(
    hidden.health.relations.some((relation) => relation.tableId === "missing"),
    false,
  );
  assert.equal(
    filterCatalog(graph, false).objects.some(
      (object) => object.id === "archived-policy",
    ),
    false,
  );
  assert.deepEqual(
    visibleTables(fixture, "", "2", true).map((table) => table.id),
    ["1", "2"],
  );
  graph.provider.capabilities.indexes = true;
  graph.provider.capabilities.viewDefinitions = true;
  assert.equal(filterCatalog(graph, true).tables[0]?.definition, "SELECT 1");
});
