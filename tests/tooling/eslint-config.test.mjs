import assert from "node:assert/strict";
import { test } from "node:test";
import { ESLint } from "eslint";

test("the actual lint configuration rejects unsafe TypeScript assertions and supports owned tooling globals", async () => {
  const eslint = new ESLint();
  const [typescript] = await eslint.lintText(
    "export const value = document!;",
    {
      filePath: "web/lint-contract.tsx",
    },
  );
  assert.ok(
    typescript.messages.some(
      ({ ruleId }) => ruleId === "@typescript-eslint/no-non-null-assertion",
    ),
  );
  const [tooling] = await eslint.lintText("console.log(process.env.TERM);", {
    filePath: "scripts/lint-contract.mjs",
  });
  assert.equal(tooling.errorCount, 0);
  assert.equal(await eslint.isPathIgnored("dist/generated.js"), true);
  assert.equal(await eslint.isPathIgnored("scripts/testCommands.mjs"), false);
});
