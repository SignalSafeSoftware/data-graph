import { execFileSync, spawnSync } from "node:child_process";
import { copyFile, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { testCommand } from "./testCommands.mjs";

const tlsRuntime = {
  execFileSync,
  spawnSync,
  copyFile,
  mkdir,
  readdir,
  rm,
  writeFile,
  testCommand,
  cwd: process.cwd,
  getuid: process.getuid,
  getgid: process.getgid,
  identifier: () => process.pid + "-" + Date.now(),
};

export async function runTlsTests(overrides = {}) {
  const {
    execFileSync,
    spawnSync,
    copyFile,
    mkdir,
    readdir,
    rm,
    writeFile,
    testCommand,
    cwd,
    getuid,
    getgid,
    identifier,
  } = { ...tlsRuntime, ...overrides };
  const root = resolve(cwd());
  const reports = join(root, "artifacts/tls-coverage");
  const image = "database-graph-tls-coverage:" + identifier();
  const container = "database-graph-tls-coverage-" + identifier();
  const docker = testCommand("docker");
  await rm(reports, { recursive: true, force: true });
  await mkdir(reports, { recursive: true });
  try {
    execFileSync(
      docker,
      ["build", "-t", image, "-f", "tests/tls/Dockerfile", "tests/tls"],
      { stdio: "inherit" },
    );
    execFileSync(
      docker,
      [
        "run",
        "--rm",
        "--name",
        container,
        "--network",
        "none",
        "--read-only",
        "--cap-drop",
        "ALL",
        "--cap-add",
        "CHOWN",
        "--security-opt",
        "no-new-privileges:true",
        "--memory",
        "256m",
        "--cpus",
        "1",
        "--pids-limit",
        "64",
        "--tmpfs",
        "/tmp:rw,size=64m",
        "--tmpfs",
        "/mysql-tls:rw,size=16m",
        "--tmpfs",
        "/mysql-ca:rw,size=4m",
        "--mount",
        `type=bind,src=${root},dst=${root},readonly`,
        "--mount",
        `type=bind,src=${reports},dst=${reports}`,
        "--workdir",
        root,
        image,
        join(root, "tests/tls/lifecycle.sh"),
        join(root, "examples/databases/mysql-tls.sh"),
        reports,
        getuid() + ":" + getgid(),
      ],
      { stdio: "inherit" },
    );
    const programs = (await readdir(reports, { withFileTypes: true })).filter(
      (entry) => entry.isDirectory() && entry.name.startsWith("mysql-tls.sh."),
    );
    if (programs.length !== 1)
      throw new Error("TLS coverage must contain exactly one owned script");
    await Promise.all(
      ["cobertura.xml", "sonarqube.xml"].map((file) =>
        copyFile(join(reports, programs[0].name, file), join(reports, file)),
      ),
    );
    await writeFile(
      join(reports, "verification.json"),
      JSON.stringify({
        status: "passed",
        image,
        source: "examples/databases/mysql-tls.sh",
        checks: [
          "fresh CA and server identity",
          "trusted mysql/localhost/IP certificate",
          "private key permissions and ownership",
          "stable identity reuse and public CA restoration",
          "every partial identity combination",
          "invalid and wrong-host identity rejection",
          "OpenSSL failure propagation and private work-directory cleanup",
        ],
        coverage: "real kcov line coverage; condition denominator unsupported",
      }),
      "utf8",
    );
  } finally {
    spawnSync(docker, ["rm", "-f", container], { stdio: "ignore" });
  }
}

if (import.meta.main) await runTlsTests();
