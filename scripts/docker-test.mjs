import { testCommand, npmCliPath } from "./testCommands.mjs";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
const dockerRuntime = {
  execFileSync,
  spawnSync,
  mkdir,
  writeFile,
  testCommand,
  setTimeout,
  fetch,
  log: console.log,
  environment: process.env,
};
export async function runDockerTests(overrides = {}) {
  const {
    execFileSync,
    spawnSync,
    mkdir,
    writeFile,
    testCommand,
    setTimeout,
    fetch,
    log,
    environment,
  } = { ...dockerRuntime, ...overrides };
  const dockerExecutable = testCommand("docker");
  const suffix = process.pid + "-" + Date.now();
  const network = "database-graph-test-" + suffix;
  const database = network + "-db";
  const app = network + "-app";
  const image = "database-graph-test:" + suffix;
  const password = "disposable-" + suffix;
  function docker(...args) {
    return execFileSync(dockerExecutable, args, { encoding: "utf8" }).trim();
  }
  function run(command, args, env = {}) {
    const result = spawnSync(command, args, {
      stdio: "inherit",
      env: { ...environment, ...env },
    });
    if (result.status !== 0)
      throw new Error(command + " failed (" + result.status + ")");
  }
  async function untilReady(check, attempts = 60) {
    if (attempts === 0)
      throw new Error("Disposable service did not become ready");
    try {
      if (await check()) return;
    } catch {
      /* The private test service is still starting. */
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
    return untilReady(check, attempts - 1);
  }
  await mkdir("artifacts", { recursive: true });
  try {
    run(dockerExecutable, ["build", "-t", image, "."]);
    docker("network", "create", network);
    docker(
      "run",
      "-d",
      "--name",
      database,
      "--network",
      network,
      "--network-alias",
      "database",
      "--memory",
      "256m",
      "--cpus",
      "1",
      "--tmpfs",
      "/var/lib/postgresql/data:rw,size=256m",
      "-e",
      "POSTGRES_DB=database_graph_test",
      "-e",
      "POSTGRES_USER=postgres",
      "-e",
      "POSTGRES_PASSWORD=" + password,
      "-p",
      "127.0.0.1::5432",
      "postgres:16-alpine",
    );
    await untilReady(() =>
      docker(
        "exec",
        database,
        "pg_isready",
        "-h",
        "127.0.0.1",
        "-U",
        "postgres",
        "-d",
        "database_graph_test",
      ).includes("accepting connections"),
    );
    const port = docker("port", database, "5432/tcp").split(":").at(-1);
    const testUrl = `postgresql://postgres:${password}@127.0.0.1:${port}/database_graph_test`;
    run(process.execPath, [npmCliPath, "run", "test:integration"], {
      DATABASE_GRAPH_TEST_URL: testUrl,
    });
    docker(
      "run",
      "-d",
      "--name",
      app,
      "--network",
      network,
      "--memory",
      "384m",
      "--cpus",
      "1",
      "--read-only",
      "--cap-drop",
      "ALL",
      "--security-opt",
      "no-new-privileges:true",
      "--init",
      "-e",
      "DATABASE_GRAPH_DEFAULT_SERVER=database",
      "-p",
      "127.0.0.1::8080",
      image,
    );
    const appPort = docker("port", app, "8080/tcp").split(":").at(-1);
    const origin = "http://127.0.0.1:" + appPort;
    await untilReady(async () => {
      const r = await fetch(origin + "/api/health");
      return r.ok;
    });
    run(process.execPath, [npmCliPath, "run", "test:browser"], {
      DATABASE_GRAPH_TEST_URL: testUrl,
      DATABASE_GRAPH_TEST_ORIGIN: origin,
    });
    const stats = docker(
      "stats",
      "--no-stream",
      "--format",
      "{{.Name}}: {{.MemUsage}}",
      app,
      database,
    );
    await writeFile(
      "artifacts/docker-verification.json",
      JSON.stringify(
        {
          status: "passed",
          image,
          tests: [
            "PostgreSQL integration",
            "built Docker image",
            "non-root read-only container",
            "browser end to end",
          ],
          stats,
        },
        null,
        2,
      ),
    );
    log(stats);
  } finally {
    for (const container of [app, database]) {
      spawnSync(dockerExecutable, ["rm", "-f", container], { stdio: "ignore" });
    }
    spawnSync(dockerExecutable, ["network", "rm", network], {
      stdio: "ignore",
    });
  }
}

if (import.meta.main) await runDockerTests();
