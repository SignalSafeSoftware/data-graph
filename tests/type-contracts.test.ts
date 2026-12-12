import assert from "node:assert/strict";
import { test } from "node:test";

test("driver-neutral interface modules carry no runtime exports or side effects", async () => {
  assert.deepEqual(Object.keys(await import("../server/adapter.js")), []);
  assert.deepEqual(Object.keys(await import("../server/client.js")), []);
});
