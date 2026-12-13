import { testCommand, npmCliPath } from "./testCommands.mjs";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtemp, chmod, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { createConnection } from "mysql2/promise";
const adapterRuntime = {
  execFileSync,
  spawnSync,
  mkdtemp,
  chmod,
  readFile,
  rm,
  randomUUID,
  createConnection,
  testCommand,
  setTimeout,
  log: console.log,
  environment: process.env,
};
export async function runAdapterTests(overrides = {}) {
  const {
    execFileSync,
    spawnSync,
    mkdtemp,
    chmod,
    readFile,
    rm,
    randomUUID,
    createConnection,
    testCommand,
    setTimeout,
    log,
    environment,
  } = { ...adapterRuntime, ...overrides };
  const suffix = randomUUID().slice(0, 8);
  const password = "disposable-" + randomUUID();
  const dockerExecutable = testCommand("docker");
  const docker = (...args) =>
    execFileSync(dockerExecutable, args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  function run(script, env) {
    const result = spawnSync(process.execPath, [npmCliPath, "run", script], {
      stdio: "inherit",
      env: { ...environment, ...env },
    });
    if (result.status !== 0) throw new Error(script + " failed");
  }
  async function untilReady(check, attempts = 120, code = "starting") {
    if (attempts === 0)
      throw new Error("Disposable adapter did not become ready: " + code);
    try {
      await check();
    } catch (error) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      return untilReady(check, attempts - 1, error.code ?? error.name);
    }
  }
  async function verifyAdapter(image) {
    const name = "database-graph-adapter-" + suffix + "-" + image.split(":")[0];
    log("Verifying " + image);
    let tlsDirectory;
    try {
      const tls = image.startsWith("mysql:");
      if (tls) {
        tlsDirectory = await mkdtemp(join(tmpdir(), "graph-test-tls-"));
        await chmod(tlsDirectory, 0o755);
        execFileSync(
          testCommand("openssl"),
          [
            "req",
            "-x509",
            "-newkey",
            "rsa:2048",
            "-nodes",
            "-days",
            "1",
            "-keyout",
            join(tlsDirectory, "server.key"),
            "-out",
            join(tlsDirectory, "server.crt"),
            "-subj",
            "/CN=localhost",
            "-addext",
            "subjectAltName=DNS:localhost,DNS:database,IP:127.0.0.1",
          ],
          { stdio: "ignore" },
        );
        await chmod(join(tlsDirectory, "server.key"), 0o644);
      }
      const postgres = image.startsWith("postgres");
      const internal = postgres ? "5432" : "3306";
      const environment = postgres
        ? [
            "POSTGRES_USER=graph_test",
            "POSTGRES_PASSWORD=" + password,
            "POSTGRES_DB=database_graph_test",
          ]
        : [
            "MYSQL_ROOT_PASSWORD=" + password,
            "MYSQL_ROOT_HOST=%",
            "MYSQL_DATABASE=database_graph_test",
          ];
      docker(
        "run",
        "--rm",
        "-d",
        "--name",
        name,
        "--memory",
        postgres ? "256m" : "512m",
        ...environment.flatMap((value) => ["-e", value]),
        "-p",
        "127.0.0.1::" + internal,
        ...(tlsDirectory
          ? ["--mount", `type=bind,src=${tlsDirectory},dst=/test-tls,readonly`]
          : []),
        image,
        ...(tlsDirectory
          ? [
              "--ssl-cert=/test-tls/server.crt",
              "--ssl-key=/test-tls/server.key",
            ]
          : []),
      );
      const info = JSON.parse(docker("inspect", name))[0];
      const port = info.NetworkSettings.Ports[internal + "/tcp"][0].HostPort;
      if (postgres) {
        await untilReady(async () => {
          const output = docker(
            "exec",
            name,
            "pg_isready",
            "-h",
            "127.0.0.1",
            "-U",
            "graph_test",
          );
          if (!output.includes("accepting connections"))
            throw new Error("starting");
        });
        run("test:integration", {
          DATABASE_GRAPH_TEST_URL: `postgresql://graph_test:${password}@127.0.0.1:${port}/database_graph_test`,
        });
      } else {
        const url = `mysql://root:${password}@127.0.0.1:${port}/database_graph_test`;
        await untilReady(async () => {
          const client = await createConnection(
            tlsDirectory
              ? {
                  host: "127.0.0.1",
                  port: Number(port),
                  user: "root",
                  password,
                  database: "database_graph_test",
                  connectTimeout: 2500,
                  ssl: {
                    ca: await readFile(join(tlsDirectory, "server.crt")),
                    rejectUnauthorized: true,
                    verifyIdentity: true,
                  },
                }
              : url,
          );
          await client.end();
        });
        run("test:integration:mysql", {
          DATABASE_GRAPH_MYSQL_TEST_URL: url,
          ...(tlsDirectory
            ? {
                DATABASE_GRAPH_MYSQL_TEST_TLS: "true",
                NODE_EXTRA_CA_CERTS: join(tlsDirectory, "server.crt"),
              }
            : {}),
        });
      }
    } finally {
      try {
        docker("stop", name);
      } catch {
        /* Container may not have started. */
      }
      if (tlsDirectory)
        await rm(tlsDirectory, { recursive: true, force: true });
    }
  }

  await ["mysql:8.4", "postgres:16-alpine", "mariadb:11.4"].reduce(
    (previous, image) => previous.then(() => verifyAdapter(image)),
    Promise.resolve(),
  );
}

if (import.meta.main) await runAdapterTests();
