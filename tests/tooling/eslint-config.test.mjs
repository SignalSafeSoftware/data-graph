import assert from "node:assert/strict";
import { test } from "node:test";
import { ESLint } from "eslint";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

test("the actual lint configuration preserves TypeScript safety, imports, unused bindings and owned tooling globals", async () => {
  const eslint = new ESLint();
  const directory = await mkdtemp(join(tmpdir(), "data-graph-lint-"));
  try {
    const filename = join(directory, "contract.tsx");
    const command = [
      fileURLToPath(
        new URL("../../node_modules/oxlint/bin/oxlint", import.meta.url),
      ),
      "-c",
      fileURLToPath(new URL("../../.oxlintrc.json", import.meta.url)),
      "--format=json",
      filename,
    ];
    await writeFile(
      filename,
      "import { Contract } from './owner'; export const value: Contract = document!; export const unsafe: any = 1; const unused = 1; const _unusedBinding = 1; export function argument(_unusedParameter: string) { return 1; } try {} catch (_unusedError) {}",
    );
    const invalid = spawnSync(process.execPath, command, { encoding: "utf8" });
    assert.equal(invalid.status, 1, invalid.stdout + invalid.stderr);
    const diagnostics = JSON.parse(invalid.stdout).diagnostics;
    const codes = diagnostics.map(({ code }) => code);
    for (const code of [
      "typescript(no-non-null-assertion)",
      "typescript(no-explicit-any)",
      "typescript(consistent-type-imports)",
      "eslint(no-unused-vars)",
    ])
      assert.ok(codes.includes(code), code);
    for (const name of ["_unusedBinding", "_unusedParameter", "_unusedError"])
      assert.ok(
        diagnostics.some(({ message }) => message.includes(name)),
        name,
      );
    await writeFile(
      filename,
      "import type { Contract } from './owner'; export const value: Contract | null = null;",
    );
    const valid = spawnSync(process.execPath, command, { encoding: "utf8" });
    assert.equal(valid.status, 0, valid.stdout + valid.stderr);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
  const [hooks] = await eslint.lintText(
    "import { useState } from 'react'; export function Component({ enabled }: { enabled: boolean }) { if (enabled) useState(0); return null; }",
    { filePath: "web/lint-contract.tsx" },
  );
  assert.ok(
    hooks.messages.some(
      ({ ruleId }) => ruleId === "react-hooks/rules-of-hooks",
    ),
  );
  const [tooling] = await eslint.lintText("console.log(process.env.TERM);", {
    filePath: "scripts/lint-contract.mjs",
  });
  assert.equal(tooling.errorCount, 0);
  assert.equal(await eslint.isPathIgnored("dist/generated.js"), true);
  assert.equal(await eslint.isPathIgnored("scripts/testCommands.mjs"), false);
});
