import "../../support/dom.js";
import assert from "node:assert/strict";
import { test } from "node:test";
const { loadTheme, THEMES } = await import("../../../web/Appearance.js");
const { selectionBreadcrumbLabel } =
  await import("../../../web/explorer/breadcrumbs.js");
import type { Selection } from "../../../web/selection.js";
import { crossesObstacle } from "../../../web/routing.js";
import { fixture } from "../../support/fixtures.js";

test("all advertised themes load locally and unknown palette names fail explicitly", async () => {
  for (const theme of THEMES) {
    const css = await loadTheme(theme);
    assert.ok(css.includes("--bs-"));
    assert.equal(/@import\s+url\(/i.test(css), false);
  }
  await assert.rejects(loadTheme("Unknown palette"), /Unknown theme/);
});

test("stale selection breadcrumbs retain safe kind labels during catalog replacement", () => {
  const cases: [Selection, string | undefined][] = [
    [{ kind: "index", tableId: "missing", objectId: "missing" }, "index"],
    [
      { kind: "constraint", tableId: "missing", objectId: "missing" },
      "constraint",
    ],
    [{ kind: "role", roleId: "missing" }, "Role"],
    [{ kind: "permission", objectId: "missing" }, "Permissions"],
    [{ kind: "database" }, undefined],
  ];
  for (const [selection, expected] of cases) {
    assert.equal(
      selectionBreadcrumbLabel(fixture, selection, undefined),
      expected,
    );
    assert.equal(
      selectionBreadcrumbLabel(fixture, selection, fixture.tables[0]),
      expected,
    );
  }
});

test("diagonal segments conservatively count as crossings instead of bypassing obstacle checks", () => {
  assert.equal(
    crossesObstacle(
      { x: 0, y: 0 },
      { x: 20, y: 20 },
      { x: 5, y: 5, width: 10, height: 10 },
    ),
    true,
  );
});
