import { test } from "node:test";
import assert from "node:assert/strict";
import { schemaTableColumns } from "../../../web/schemaTableColumns.js";
import { clientPage, stableQuery } from "@signalsafe/data-table/query";
import { fixture } from "../../support/fixtures.js";
test("schema rows retain database order by default and metadata fields autosize", () => {
  const base = fixture.tables[0];
  assert.ok(base);
  const table = { ...base, columns: [...base.columns].reverse() };
  const columns = schemaTableColumns(table, fixture);
  assert.ok(columns.every((column) => column.sortable === false));
  assert.ok(columns.every((column) => !column.operators?.length));
  const config = {
    id: "schema",
    caption: "Schema",
    getRowId: (row: (typeof table.columns)[number]) => row.name,
    columns,
    defaultSort: [],
    stableSortColumn: "ordinal",
    pageSize: 25,
    pageSizes: [25],
  };
  const query = stableQuery(
    { page: 0, pageSize: 25, filters: [], sort: [] },
    "ordinal",
  );
  const result = clientPage(
    {
      kind: "client",
      key: "schema",
      rows: table.columns.map((column) => ({ ...column })),
    },
    query,
    config,
  );
  assert.deepEqual(
    result.rows.map((row) => row.name),
    table.columns.map((row) => row.name),
  );
  assert.ok(
    columns
      .filter((column) => !column.hidden)
      .every((column) => column.sizing === "auto"),
  );
  assert.deepEqual(
    columns.filter((column) => !column.hidden).map((column) => column.id),
    ["keys", "name", "type", "nullable", "default"],
  );
});
