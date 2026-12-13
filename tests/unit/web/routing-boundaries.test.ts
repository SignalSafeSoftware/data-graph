import { test } from "node:test";

import assert from "node:assert/strict";

import { orthogonalRoute, routeLabel } from "../../../web/routing.js";

test("routing fails cleanly when trapped and label placement accepts degenerate and vertical routes", () => {
  const trapped = orthogonalRoute(
    { x: 0, y: 0 },
    { x: 100, y: 100 },
    [{ x: -100, y: -100, width: 400, height: 400 }],
    0,
  );
  assert.deepEqual(trapped, []);
  assert.equal(routeLabel([{ x: 0, y: 0 }], [], []), undefined);
  const repeated = routeLabel(
    [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ],
    [],
    [],
  );
  assert.ok(repeated);
  const occupied = [{ x: -300, y: 0, width: 600, height: 200 }];
  const label = routeLabel(
    [
      { x: 0, y: 0 },
      { x: 0, y: 200 },
    ],
    [],
    occupied,
    "A vertical relationship",
  );
  assert.ok(label);
  assert.ok(label.anchor);
  const blockedConnector = routeLabel(
    [
      { x: 0, y: 0 },
      { x: 0, y: 200 },
    ],
    [{ x: -30, y: -500, width: 20, height: 1000 }],
    [],
    "Keep the connector outside a card",
  );
  assert.ok(blockedConnector?.anchor);
  assert.ok(blockedConnector.x > 0);
});
