import "../../support/dom.js";
import assert from "node:assert/strict";
import { test } from "node:test";

test("the browser entry point reports a missing mount element before starting requests", async (t) => {
  let requests = 0;
  t.mock.method(globalThis, "fetch", async () => {
    requests++;
    throw new Error("App should not start without a root");
  });
  document.body.innerHTML = "";
  await assert.rejects(import("../../../web/main.js"), /Missing app root/);
  assert.equal(requests, 0);
});
