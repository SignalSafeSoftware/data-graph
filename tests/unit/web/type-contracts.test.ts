import assert from "node:assert/strict";
import { test } from "node:test";

test("driver-neutral interface modules carry no runtime exports or side effects", async () => {
  assert.deepEqual(
    Object.keys(await import("../../../server/database/adapter.js")),
    [],
  );
  assert.deepEqual(
    Object.keys(await import("../../../server/http/context.js")),
    [],
  );
  assert.deepEqual(
    Object.keys(await import("../../../web/canvasTypes.js")),
    [],
  );
  assert.deepEqual(
    Object.keys(await import("../../../web/relationCanvasTypes.js")),
    [],
  );
  assert.deepEqual(
    Object.keys(await import("../../../server/database/client.js")),
    [],
  );
});
