import { spawnSync } from "node:child_process";
import { glob, mkdir, readFile, readdir, rm } from "node:fs/promises";
import { isAbsolute, matchesGlob, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CoverageReport } from "monocart-coverage-reports";
import { npmCliPath } from "./testCommands.mjs";

const rawDirectory = ".coverage-v8";
const reportDirectory = "coverage";
const metrics = ["lines", "branches", "functions", "statements"];

export function requireCompleteCoverage(summary, expectedFiles) {
  if (!summary || expectedFiles.length === 0)
    throw new Error("Coverage requires a nonempty owned-source inventory");
  for (const file of ["total", ...expectedFiles]) {
    for (const metric of metrics) {
      const value = summary[file]?.[metric];
      if (
        !value ||
        !Number.isInteger(value.total) ||
        value.total < 0 ||
        !Number.isInteger(value.covered) ||
        value.covered !== value.total ||
        (file === "total" && metric === "lines" && value.total === 0)
      )
        throw new Error(`Incomplete ${metric} coverage: ${file}`);
    }
  }
}

export async function generateCoverage({
  check = false,
  root = process.cwd(),
} = {}) {
  const config = JSON.parse(
    await readFile(resolve(root, "coverage.config.json"), "utf8"),
  );
  const owned = (path) => {
    const source = relative(
      root,
      isAbsolute(path) ? path : resolve(root, path),
    );
    return (
      config.include.some((pattern) => matchesGlob(source, pattern)) &&
      !config.exclude.some((pattern) => matchesGlob(source, pattern))
    );
  };
  const files = [];
  for await (const file of glob(config.include, { cwd: root })) {
    if (owned(file)) files.push(resolve(root, file));
  }
  const inputs = await readdir(resolve(root, rawDirectory));
  if (
    !inputs.some(
      (file) => file.startsWith("coverage-") && file.endsWith(".json"),
    )
  )
    throw new Error("No native coverage inputs collected");
  const report = new CoverageReport({
    baseDir: root,
    outputDir: resolve(root, reportDirectory),
    reports: config.reporter,
    entryFilter: (entry) =>
      entry.url.startsWith("file:") && owned(fileURLToPath(entry.url)),
    sourceFilter: owned,
    all: { dir: root, filter: owned },
    cleanCache: true,
  });
  await report.addFromDir(resolve(root, rawDirectory));
  if (!(await report.generate()))
    throw new Error("No coverage report generated");
  const summary = JSON.parse(
    await readFile(
      resolve(root, reportDirectory, "coverage-summary.json"),
      "utf8",
    ),
  );
  if (check)
    requireCompleteCoverage(
      summary,
      files.map((file) => relative(root, file)),
    );
  return summary;
}

export async function runCoverage(mode, script, runtime = {}) {
  const spawn = runtime.spawnSync ?? spawnSync;
  const environment = runtime.environment ?? process.env;
  if (!["reset", "append", "check"].includes(mode))
    throw new Error("Expected coverage mode reset, append or check");
  if (mode === "check") return generateCoverage({ check: true });
  if (!script) throw new Error("Coverage collection requires an npm script");
  if (mode === "reset") {
    await rm(rawDirectory, { recursive: true, force: true });
    await rm(reportDirectory, { recursive: true, force: true });
  }
  await mkdir(rawDirectory, { recursive: true });
  const result = spawn(process.execPath, [npmCliPath, "run", script], {
    stdio: "inherit",
    env: { ...environment, NODE_V8_COVERAGE: resolve(rawDirectory) },
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(`Coverage test script failed: ${script}`);
  return generateCoverage();
}

if (import.meta.main) await runCoverage(...process.argv.slice(2));
