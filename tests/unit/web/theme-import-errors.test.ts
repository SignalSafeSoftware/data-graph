import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { loadTheme, THEMES } from "../../../web/Appearance.js";
import { diagramPdf } from "../../../web/exports/pdf.js";

// This process deliberately has no browser asset loader: CSS cannot load in Node.
test("theme loading propagates failed stylesheet imports for every advertised palette", async () => {
  for (const theme of THEMES) {
    await assert.rejects(loadTheme(theme), {
      code: "ERR_UNKNOWN_FILE_EXTENSION",
    });
  }
});

for (const specifier of ["pdf-lib", "@pdf-lib/fontkit"]) {
  test(`PDF export propagates a failed ${specifier} engine chunk`, async () => {
    const failure = new Error(`Unable to load ${specifier} export chunk`);
    const hooks = registerHooks({
      resolve(name, context, nextResolve) {
        if (
          name === specifier &&
          context.parentURL?.endsWith("/web/exports/pdf.ts")
        ) {
          throw failure;
        }
        return nextResolve(name, context);
      },
    });
    try {
      await assert.rejects(
        diagramPdf(
          { title: "Empty", nodes: [], edges: [], groups: [] },
          new Uint8Array(),
        ),
        failure,
      );
    } finally {
      hooks.deregister();
    }
  });
}
