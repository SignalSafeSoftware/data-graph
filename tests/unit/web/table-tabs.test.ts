import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveTableTabs } from "../../../web/tableTabs.js";
import { defaultGrouping } from "../../../web/grouping.js";
import { table } from "../../support/fixtures.js";

test("same-named tables across schemas retain independent tab identities", () => {
  const tables = [
    table("public-course", "content_course"),
    table("archive-course", "content_course", "archive"),
  ];
  const tabs = resolveTableTabs(
    tables.map((value) => ({ id: value.id, tableId: value.id })),
    tables,
    defaultGrouping(tables),
  );
  assert.equal(tabs[0]?.label, "Content / course");
  assert.equal(tabs[0]?.label, tabs[1]?.label);
  assert.notEqual(tabs[0]?.tabId, tabs[1]?.tabId);
  const byTab = new Map(tabs.map((opened) => [opened.tabId, opened]));
  assert.equal(byTab.get("table:archive-course")?.table.schema, "archive");
  assert.deepEqual(
    tabs
      .filter((opened) => opened.tabId !== "table:archive-course")
      .map((opened) => opened.table.schema),
    ["public"],
  );
});

test("referenced rows with identical displayed values retain their own filters", () => {
  const course = table("course", "content_course");
  const tabs = resolveTableTabs(
    [
      {
        id: "reference:primary",
        tableId: course.id,
        filters: [{ column: "id", operator: "equals", value: "4" }],
      },
      {
        id: "reference:legacy",
        tableId: course.id,
        filters: [{ column: "legacy_id", operator: "equals", value: "4" }],
      },
    ],
    [course],
    defaultGrouping([course]),
  );
  assert.equal(tabs[0]?.label, "Content / course [4]");
  assert.equal(tabs[0]?.label, tabs[1]?.label);
  assert.notEqual(tabs[0]?.tabId, tabs[1]?.tabId);
  assert.equal(tabs[1]?.filters?.[0]?.column, "legacy_id");
});

test("table names cannot collide with fixed views and unavailable tables are omitted", () => {
  const sql = table("sql-table", "SQL");
  const tabs = resolveTableTabs(
    [
      { id: sql.id, tableId: sql.id },
      { id: "missing", tableId: "missing" },
    ],
    [sql],
    { enabled: false, rules: [] },
  );
  assert.equal(tabs.length, 1);
  assert.equal(tabs[0]?.label, "SQL");
  assert.equal(tabs[0]?.tabId, "table:sql-table");
  assert.notEqual(tabs[0]?.tabId, "SQL");
});
