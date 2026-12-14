import { test } from "node:test";
import assert from "node:assert/strict";
import { runTlsTests } from "../../scripts/tls-test.mjs";

function fixture({ failure, programs = ["mysql-tls.sh.hash"] } = {}) {
  const commands = [];
  const copies = [];
  const writes = [];
  const resources = [];
  const runtime = {
    cwd: () => "/private/project",
    getuid: () => 1001,
    getgid: () => 1002,
    identifier: () => "fixture",
    testCommand: () => "/usr/bin/docker",
    rm: async (...args) => resources.push(["rm", ...args]),
    mkdir: async (...args) => resources.push(["mkdir", ...args]),
    copyFile: async (...args) => copies.push(args),
    writeFile: async (...args) => writes.push(args),
    readdir: async () => [
      { name: "index.html", isDirectory: () => false },
      { name: "unrelated", isDirectory: () => true },
      ...programs.map((name) => ({ name, isDirectory: () => true })),
    ],
    execFileSync(command, args, options) {
      commands.push({ command, args, options });
      if (args[0] === failure) throw new Error(failure + " failed");
    },
    spawnSync(command, args, options) {
      commands.push({ command, args, options });
    },
  };
  return { runtime, commands, copies, writes, resources };
}

test("TLS orchestration uses only private temporary filesystems and records real coverage reports", async () => {
  const { runtime, commands, copies, writes, resources } = fixture();
  await runTlsTests(runtime);
  const run = commands.find(({ args }) => args[0] === "run");
  for (const required of [
    "--read-only",
    "none",
    "ALL",
    "CHOWN",
    "no-new-privileges:true",
    "/mysql-tls:rw,size=16m",
    "/mysql-ca:rw,size=4m",
    "type=bind,src=/private/project,dst=/private/project,readonly",
    "1001:1002",
  ])
    assert.ok(run.args.includes(required), required);
  assert.deepEqual(resources, [
    [
      "rm",
      "/private/project/artifacts/tls-coverage",
      { recursive: true, force: true },
    ],
    ["mkdir", "/private/project/artifacts/tls-coverage", { recursive: true }],
  ]);
  assert.deepEqual(copies, [
    [
      "/private/project/artifacts/tls-coverage/mysql-tls.sh.hash/cobertura.xml",
      "/private/project/artifacts/tls-coverage/cobertura.xml",
    ],
    [
      "/private/project/artifacts/tls-coverage/mysql-tls.sh.hash/sonarqube.xml",
      "/private/project/artifacts/tls-coverage/sonarqube.xml",
    ],
  ]);
  assert.equal(JSON.parse(writes[0][1]).status, "passed");
  assert.deepEqual(commands.at(-1).args, [
    "rm",
    "-f",
    "database-graph-tls-coverage-fixture",
  ]);
});

test("TLS build and execution failures clean only the recorded test container and never claim success", async () => {
  for (const failure of ["build", "run"]) {
    const { runtime, commands, writes } = fixture({ failure });
    await assert.rejects(runTlsTests(runtime), new RegExp(failure + " failed"));
    assert.equal(writes.length, 0);
    assert.deepEqual(commands.at(-1).args, [
      "rm",
      "-f",
      "database-graph-tls-coverage-fixture",
    ]);
  }
});

test("TLS reports cannot qualify a missing or ambiguous owned-script result", async () => {
  for (const programs of [[], ["mysql-tls.sh.first", "mysql-tls.sh.second"]]) {
    const { runtime, commands, copies, writes } = fixture({ programs });
    await assert.rejects(runTlsTests(runtime), /exactly one owned script/);
    assert.equal(copies.length, 0);
    assert.equal(writes.length, 0);
    assert.equal(commands.at(-1).args[0], "rm");
  }
});
