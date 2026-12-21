import assert from "node:assert/strict";
import { test } from "node:test";
import { ESLint } from "eslint";
import { spawnSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

test("Oxlint enforces type safety, web-only hooks and tooling globals", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "data-graph-lint-"));
  const lint = () =>
    spawnSync(
      process.execPath,
      [
        fileURLToPath(
          new URL("../../node_modules/oxlint/bin/oxlint", import.meta.url),
        ),
        "--format=json",
        "--deny-warnings",
        "--report-unused-disable-directives",
        ".",
      ],
      { cwd, encoding: "utf8" },
    );
  async function fixture(file, source) {
    const path = join(cwd, file);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, source);
  }
  try {
    await copyFile(
      new URL("../../.oxlintrc.json", import.meta.url),
      join(cwd, ".oxlintrc.json"),
    );
    await fixture(
      "contract.tsx",
      "import { Contract } from './owner'; export const value: Contract = document!; export const unsafe: any = 1; const unused = 1; const _unusedBinding = 1; export function argument(_unusedParameter: string) { return 1; } try {} catch (_unusedError) {}",
    );
    const conditional =
      "import { useState } from 'react'; export function Component({ enabled }: { enabled: boolean }) { if (enabled) useState(0); return null; }";
    await fixture("web/view.tsx", conditional);
    await fixture("scripts/check.mjs", "console.log(missingGlobal);");
    await fixture(
      "web/memo.tsx",
      "import { useMemo } from 'react'; export function Example({ x }) { return useMemo(() => ({ y: x.y }), [x?.y]); }",
    );
    const invalid = lint();
    assert.equal(invalid.status, 1, invalid.stdout + invalid.stderr);
    const diagnostics = JSON.parse(invalid.stdout).diagnostics;
    const codes = diagnostics.map(({ code }) => code);
    for (const code of [
      "typescript(no-non-null-assertion)",
      "typescript(no-explicit-any)",
      "typescript(consistent-type-imports)",
      "eslint(no-unused-vars)",
      "react-hooks(rules-of-hooks)",
      "react(preserve-manual-memoization)",
      "eslint(no-undef)",
    ])
      assert.ok(codes.includes(code), code);
    for (const name of ["_unusedBinding", "_unusedParameter", "_unusedError"])
      assert.ok(
        diagnostics.some(({ message }) => message.includes(name)),
        name,
      );
    await fixture(
      "contract.tsx",
      "import type { Contract } from './owner'; export const value: Contract | null = null;",
    );
    await fixture(
      "web/view.tsx",
      conditional.replace("if (enabled) useState(0)", "useState(enabled)"),
    );
    await fixture(
      "web/memo.tsx",
      "import { useMemo } from 'react'; export function Example({ x }) { return useMemo(() => ({ y: x.y }), [x.y]); }",
    );
    await fixture("tests/sample.tsx", conditional);
    await fixture("scripts/check.mjs", "console.log(process.env.TERM);");
    await fixture("scripts/check.cjs", "module.exports = 1;");
    await fixture("dist/generated.js", "missingGlobal();");
    const valid = lint();
    assert.equal(valid.status, 0, valid.stdout + valid.stderr);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test("ESLint retains script checks and React compiler safeguards", async () => {
  const eslint = new ESLint();
  const [script] = await eslint.lintText(
    "function sample(x, x) { return 010; }",
    { filePath: "scripts/check.cjs" },
  );
  assert.deepEqual(script.messages.map(({ ruleId }) => ruleId).sort(), [
    "no-dupe-args",
    "no-octal",
  ]);
  const [ts] = await eslint.lintText("const x=010;", {
    filePath: "shared/check.ts",
  });
  assert.equal(ts.fatalErrorCount, 1);
  const { rules } = await eslint.calculateConfigForFile("web/view.tsx");
  for (const name of ["config", "gating"])
    assert.equal(rules["react-hooks/" + name][0], 2);
  assert.equal(await eslint.isPathIgnored("dist/generated.js"), true);
  assert.equal(await eslint.isPathIgnored("scripts/testCommands.mjs"), false);
});
