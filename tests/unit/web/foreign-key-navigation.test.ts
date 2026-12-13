import { test } from "node:test";
import assert from "node:assert/strict";
import {
  referencedRowFilters,
  referencePreferences,
  referencedRowKey,
} from "../../../web/foreignKeyNavigation.js";
import { fixture } from "../../support/fixtures.js";

test("foreign-key navigation matches composite target columns using source row values", () => {
  const key = fixture.foreignKeys[0];
  assert.ok(key);
  assert.deepEqual(referencedRowFilters(key, ["id", "owner_id"], ["12", "7"]), [
    { column: "id", operator: "equals", value: "7" },
    { column: "owner_id", operator: "equals", value: "12" },
  ]);
  assert.equal(
    referencedRowFilters(key, ["id", "owner_id"], ["12", null]),
    null,
  );
  assert.equal(referencedRowFilters(key, ["id"], ["12"]), null);
});

test("referenced tabs keep independent queries when one filter is cleared", () => {
  const scope = { application: "test", user: "reader", company: "local" };
  const firstFilters = [
    { column: "id", operator: "equals" as const, value: "7" },
  ];
  const secondFilters = [
    { column: "id", operator: "equals" as const, value: "8" },
  ];
  const first = referencePreferences(scope, "rows:1", firstFilters);
  const second = referencePreferences(scope, "rows:1", secondFilters);
  const initial = first.read();
  assert.deepEqual(initial, first.read());
  assert.ok(
    typeof initial === "object" &&
      initial !== null &&
      "page" in initial &&
      "filters" in initial,
  );
  assert.equal(initial.page, 0);
  assert.deepEqual(initial.filters, firstFilters);
  const secondQuery = second.read();
  first.write({
    version: 1,
    tableId: "rows:1",
    scope: "test",
    pageSize: 25,
    page: 0,
    sort: [],
    filters: [],
  });
  assert.deepEqual(second.read(), secondQuery);
  assert.notDeepEqual(first.read(), second.read());
});

test("referenced-row identity ignores composite key order and separates rows and tables", () => {
  const filters = [
    { column: "tenant_id", operator: "equals" as const, value: "2" },
    { column: "id", operator: "equals" as const, value: "7" },
  ];
  assert.equal(
    referencedRowKey("accounts", filters),
    referencedRowKey("accounts", [...filters].reverse()),
  );
  assert.notEqual(
    referencedRowKey("accounts", filters),
    referencedRowKey("orders", filters),
  );
  assert.notEqual(
    referencedRowKey("accounts", filters),
    referencedRowKey("accounts", [
      { column: "tenant_id", operator: "equals", value: "2" },
      { column: "id", operator: "equals", value: "8" },
    ]),
  );
});
