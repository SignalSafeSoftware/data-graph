import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { mock, test } from "node:test";
import { CoverageReport } from "monocart-coverage-reports";
import {
  generateCoverage,
  requireCompleteCoverage,
  runCoverage,
} from "../../scripts/coverage.mjs";

const metrics = ["lines", "branches", "functions", "statements"];
const complete = () =>
  Object.fromEntries(
    metrics.map((metric) => [metric, { total: 1, covered: 1 }]),
  );

test("coverage completion requires every owned file and exact raw counters", () => {
  const file = "/owned/source.mjs";
  assert.doesNotThrow(() =>
    requireCompleteCoverage({ total: complete(), [file]: complete() }, [file]),
  );
  for (const summary of [undefined, {}, { total: complete() }])
    assert.throws(() => requireCompleteCoverage(summary, [file]), /coverage/i);
  assert.throws(() => requireCompleteCoverage({}, []), /nonempty/);
  for (const name of ["total", file]) {
    for (const metric of metrics) {
      for (const value of [
        undefined,
        { total: 1.5, covered: 1.5 },
        { total: -1, covered: -1 },
        { total: 1, covered: 0.5 },
        { total: 1, covered: 0 },
        { total: 1, covered: 2 },
      ]) {
        const summary = { total: complete(), [file]: complete() };
        summary[name][metric] = value;
        assert.throws(
          () => requireCompleteCoverage(summary, [file]),
          /Incomplete/,
        );
      }
    }
  }
  const empty = { total: complete(), [file]: complete() };
  empty.total.lines = { total: 0, covered: 0 };
  assert.throws(() => requireCompleteCoverage(empty, [file]), /Incomplete/);
});

test("direct Monocart collection resets stale reports, accumulates runs and preserves child failures", async () => {
  const root = await mkdtemp(join(tmpdir(), "data-graph-coverage-"));
  const original = process.cwd();
  const cli = resolve("scripts/coverage.mjs");
  try {
    await writeFile(
      join(root, "coverage.config.json"),
      JSON.stringify({
        include: ["*.mjs"],
        exclude: ["excluded.mjs"],
        reporter: ["lcov", "json-summary"],
      }),
    );
    await writeFile(
      join(root, "package.json"),
      JSON.stringify({
        type: "module",
        scripts: {
          probe: "node source.mjs",
          fail: "node -e 'process.exit(7)'",
        },
      }),
    );
    await writeFile(join(root, "source.mjs"), "export const value = 42;\n");
    await writeFile(
      join(root, "excluded.mjs"),
      "throw new Error('excluded');\n",
    );
    process.chdir(root);
    await assert.rejects(
      () => runCoverage("invalid"),
      /Expected coverage mode/,
    );
    await assert.rejects(() => runCoverage("reset"), /requires an npm script/);
    const failure = new Error("Unable to launch child");
    await assert.rejects(
      () =>
        runCoverage("append", "probe", {
          environment: { RETAINED: "test setting" },
          spawnSync(command, args, options) {
            assert.equal(command, process.execPath);
            assert.deepEqual(args.slice(1), ["run", "probe"]);
            assert.equal(options.env.RETAINED, "test setting");
            assert.equal(options.env.NODE_V8_COVERAGE, resolve(".coverage-v8"));
            return { error: failure };
          },
        }),
      failure,
    );
    await assert.rejects(
      () =>
        runCoverage("append", "probe", { spawnSync: () => ({ status: null }) }),
      /test script failed/,
    );
    await assert.rejects(() => generateCoverage(), /No native coverage inputs/);
    await writeFile(join(root, ".coverage-v8/coverage-stale.json"), "{}");
    await mkdir(join(root, "coverage"));
    await writeFile(join(root, "coverage/stale.txt"), "old report");
    await runCoverage("reset", "probe");
    await assert.rejects(
      () => readFile(join(root, "coverage/stale.txt")),
      /ENOENT/,
    );
    const generate = mock.method(
      CoverageReport.prototype,
      "generate",
      async () => undefined,
    );
    await assert.rejects(
      () => generateCoverage({ root }),
      /No coverage report/,
    );
    generate.mock.restore();
    const first = await readFile(join(root, "coverage/lcov.info"), "utf8");
    assert.match(first, /source\.mjs/);
    assert.doesNotMatch(first, /excluded\.mjs/);
    await writeFile(join(root, ".coverage-v8/retained.txt"), "first run");
    await runCoverage("append", "probe", { environment: process.env });
    assert.equal(
      await readFile(join(root, ".coverage-v8/retained.txt"), "utf8"),
      "first run",
    );
    await runCoverage("check");
    const checked = spawnSync(process.execPath, [cli, "check"], {
      encoding: "utf8",
    });
    assert.equal(checked.status, 0, checked.stderr + checked.stdout);
    await assert.rejects(
      () => runCoverage("append", "fail"),
      /test script failed/,
    );
    await writeFile(join(root, "unexecuted.mjs"), "export const absent = 1;\n");
    await assert.rejects(() => runCoverage("check"), /Incomplete/);
    await rm(join(root, ".coverage-v8"), { recursive: true });
    await assert.rejects(() => generateCoverage(), /ENOENT/);
  } finally {
    process.chdir(original);
    await rm(root, { recursive: true, force: true });
  }
});
