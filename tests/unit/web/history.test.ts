import assert from "node:assert/strict";
import { test } from "node:test";
import type { NavigationHistory } from "../../../web/history.js";
import { pushHistory, stepHistory } from "../../../web/history.js";

test("navigation history uses a database fallback for an empty history and retains only its latest 100 entries", () => {
  const empty = { entries: [], index: 0 };
  assert.equal(pushHistory(empty, { kind: "database" }), empty);
  const missing = pushHistory(empty, { kind: "table", tableId: "first" });
  assert.deepEqual(missing, {
    entries: [{ kind: "table", tableId: "first" }],
    index: 0,
  });
  let history: NavigationHistory = missing;
  for (let i = 1; i <= 101; i++)
    history = pushHistory(history, { kind: "table", tableId: String(i) });
  assert.equal(history.entries.length, 100);
  assert.deepEqual(history.entries[0], { kind: "table", tableId: "2" });
  assert.deepEqual(history.entries[99], { kind: "table", tableId: "101" });
  assert.equal(history.index, 99);
  assert.equal(stepHistory(history, -1000).index, 0);
});
