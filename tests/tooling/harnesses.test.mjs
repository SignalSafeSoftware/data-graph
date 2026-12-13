import assert from "node:assert/strict";
import { constants } from "node:fs";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import { testCommand, npmCliPath } from "../../scripts/testCommands.mjs";
import { runAdapterTests } from "../../scripts/adapter-test.mjs";
import { runDockerTests } from "../../scripts/docker-test.mjs";
import {
  waitForCanvasStability,
  isDarkTheme,
  hasNeighborhoodNodes,
  elementTransform,
  foregroundColor,
  backgroundColor,
  hasHorizontalOverflow,
  setTextScale,
  hasStoredTestPassword,
  sessionStorageSize,
} from "../../scripts/browser/document.mjs";
import { runBrowserTests } from "../../scripts/browser-test.mjs";

test("trusted command resolution checks executable candidates and canonicalizes the first match", () => {
  const calls = [];
  const result = testCommand("docker", {
    directories: ["/missing", "/trusted", "/unused"],
    access(path, mode) {
      calls.push([path, mode]);
      if (path.startsWith("/missing/")) throw new Error("missing");
    },
    realpath(path) {
      return path + "-resolved";
    },
  });
  assert.equal(result, "/trusted/docker-resolved");
  assert.deepEqual(calls, [
    ["/missing/docker", constants.X_OK],
    ["/trusted/docker", constants.X_OK],
  ]);
  assert.match(npmCliPath, /npm/);
  assert.throws(
    () => testCommand("data-graph-command-that-does-not-exist"),
    /Install the required test command/,
  );
});

function adapterRuntime() {
  const commands = [];
  const runs = [];
  const connections = [];
  const removed = [];
  const sleeps = [];
  const runtime = {
    environment: { ADAPTER_BASE: "retained" },
    log() {},
    testCommand: (name) => "/trusted/" + name,
    randomUUID: () => "fixture-uuid",
    mkdtemp: async () => "/tmp/disposable-graph-tls",
    chmod: async () => {},
    readFile: async () => "test CA certificate",
    rm: async (...args) => {
      removed.push(args);
    },
    setTimeout(resolve, delay) {
      sleeps.push(delay);
      resolve();
    },
    execFileSync(command, args, options) {
      commands.push({ command, args, options });
      if (args[0] === "inspect") {
        return JSON.stringify([
          {
            NetworkSettings: {
              Ports: {
                "5432/tcp": [{ HostPort: "25432" }],
                "3306/tcp": [{ HostPort: "23306" }],
              },
            },
          },
        ]);
      }
      if (args[0] === "exec") return "accepting connections\n";
      return "container-id\n";
    },
    spawnSync(command, args, options) {
      runs.push({ command, args, options });
      return { status: 0 };
    },
    async createConnection(options) {
      connections.push(options);
      return { async end() {} };
    },
  };
  return { runtime, commands, runs, connections, removed, sleeps };
}

test("adapter orchestration preserves isolated credentials, TLS verification, supported images and cleanup", async () => {
  const { runtime, commands, runs, connections, removed } = adapterRuntime();
  await runAdapterTests(runtime);
  const starts = commands.filter(({ args }) => args[0] === "run");
  assert.equal(starts.length, 3);
  for (const { args } of starts) {
    assert.ok(args.includes("--rm"));
    assert.ok(
      args.some(
        (value) => value === "127.0.0.1::5432" || value === "127.0.0.1::3306",
      ),
    );
    assert.ok(
      args.includes("POSTGRES_PASSWORD=disposable-fixture-uuid") ||
        args.includes("MYSQL_ROOT_PASSWORD=disposable-fixture-uuid"),
    );
  }
  assert.ok(starts[0].args.includes("mysql:8.4"));
  assert.ok(starts[0].args.includes("--ssl-cert=/test-tls/server.crt"));
  assert.ok(starts[1].args.includes("postgres:16-alpine"));
  assert.ok(starts[2].args.includes("mariadb:11.4"));
  assert.equal(connections.length, 2);
  assert.equal(connections[0].ssl.rejectUnauthorized, true);
  assert.equal(connections[0].ssl.verifyIdentity, true);
  assert.equal(connections[0].ssl.ca, "test CA certificate");
  assert.match(
    connections[1],
    /^mysql:\/\/root:disposable-fixture-uuid@127\.0\.0\.1:23306\/database_graph_test$/,
  );
  assert.deepEqual(
    runs.map(({ args }) => args.slice(-1)[0]),
    ["test:integration:mysql", "test:integration", "test:integration:mysql"],
  );
  assert.equal(runs[0].options.env.DATABASE_GRAPH_MYSQL_TEST_TLS, "true");
  assert.equal(
    runs[0].options.env.NODE_EXTRA_CA_CERTS,
    "/tmp/disposable-graph-tls/server.crt",
  );
  assert.equal(runs[1].options.env.ADAPTER_BASE, "retained");
  assert.equal(runs[2].options.env.DATABASE_GRAPH_MYSQL_TEST_TLS, undefined);
  assert.equal(commands.filter(({ args }) => args[0] === "stop").length, 3);
  assert.deepEqual(removed, [
    ["/tmp/disposable-graph-tls", { recursive: true, force: true }],
  ]);
});

test("adapter readiness retries database codes and ordinary errors without losing cleanup", async () => {
  const { runtime, sleeps, commands } = adapterRuntime();
  let mysqlAttempts = 0;
  const connect = runtime.createConnection;
  runtime.createConnection = async (options) => {
    mysqlAttempts++;
    if (mysqlAttempts === 1)
      throw Object.assign(new Error("starting"), { code: "ECONNREFUSED" });
    if (mysqlAttempts === 2) throw new Error("initializing");
    return connect(options);
  };
  const execute = runtime.execFileSync;
  let postgresAttempts = 0;
  runtime.execFileSync = (command, args, options) => {
    if (args[0] === "exec" && postgresAttempts++ === 0) return "no response";
    if (args[0] === "stop") throw new Error("already removed");
    return execute(command, args, options);
  };
  await runAdapterTests(runtime);
  assert.deepEqual(sleeps, [500, 500, 500]);
  assert.equal(commands.filter(({ args }) => args[0] === "run").length, 3);
});

test("adapter readiness has a bounded timeout and always removes TLS material", async () => {
  const { runtime, sleeps, removed, commands } = adapterRuntime();
  runtime.createConnection = async () => {
    throw Object.assign(new Error("starting"), { code: "ECONNREFUSED" });
  };
  await assert.rejects(
    runAdapterTests(runtime),
    /Disposable adapter did not become ready: ECONNREFUSED/,
  );
  assert.equal(sleeps.length, 120);
  assert.equal(removed.length, 1);
  assert.equal(commands.filter(({ args }) => args[0] === "stop").length, 1);
});

test("adapter child failure fails verification while preserving cleanup", async () => {
  const { runtime, removed, commands } = adapterRuntime();
  runtime.spawnSync = () => ({ status: 7 });
  await assert.rejects(
    runAdapterTests(runtime),
    /test:integration:mysql failed/,
  );
  assert.equal(removed.length, 1);
  assert.equal(commands.filter(({ args }) => args[0] === "stop").length, 1);
});

function dockerRuntime() {
  const commands = [];
  const runs = [];
  const writes = [];
  const sleeps = [];
  const runtime = {
    environment: { DOCKER_BASE: "retained" },
    log() {},
    testCommand: (name) => "/trusted/" + name,
    mkdir: async () => {},
    writeFile: async (...args) => {
      writes.push(args);
    },
    setTimeout(resolve, delay) {
      sleeps.push(delay);
      resolve();
    },
    fetch: async () => ({ ok: true }),
    execFileSync(command, args, options) {
      commands.push({ command, args, options });
      if (args[0] === "exec") return "accepting connections\n";
      if (args[0] === "port")
        return args[2] === "5432/tcp"
          ? "127.0.0.1:25432\n"
          : "127.0.0.1:28080\n";
      if (args[0] === "stats") return "private-app: 80MiB / 384MiB\n";
      return "container\n";
    },
    spawnSync(command, args, options) {
      runs.push({ command, args, options });
      return { status: 0 };
    },
  };
  return { runtime, commands, runs, writes, sleeps };
}

test("Docker orchestration checks private PostgreSQL and hardened built application before recording success", async () => {
  const { runtime, commands, runs, writes } = dockerRuntime();
  await runDockerTests(runtime);
  const app = commands.find(
    ({ args }) => args[0] === "run" && args.includes("--read-only"),
  );
  assert.ok(app);
  for (const flag of [
    "--cap-drop",
    "ALL",
    "no-new-privileges:true",
    "--init",
    "127.0.0.1::8080",
  ])
    assert.ok(app.args.includes(flag));
  const database = commands.find(
    ({ args }) => args[0] === "run" && args.includes("postgres:16-alpine"),
  );
  assert.ok(database.args.includes("127.0.0.1::5432"));
  assert.ok(database.args.includes("/var/lib/postgresql/data:rw,size=256m"));
  const integration = runs.find(({ args }) =>
    args.includes("test:integration"),
  );
  const browser = runs.find(({ args }) => args.includes("test:browser"));
  assert.equal(
    browser.options.env.DATABASE_GRAPH_TEST_ORIGIN,
    "http://127.0.0.1:28080",
  );
  assert.equal(
    browser.options.env.DATABASE_GRAPH_TEST_URL,
    integration.options.env.DATABASE_GRAPH_TEST_URL,
  );
  assert.match(
    browser.options.env.DATABASE_GRAPH_TEST_URL,
    /@127\.0\.0\.1:25432\/database_graph_test$/,
  );
  assert.equal(browser.options.env.DOCKER_BASE, "retained");
  assert.equal(writes[0][0], "artifacts/docker-verification.json");
  assert.equal(JSON.parse(writes[0][1]).status, "passed");
  assert.deepEqual(
    runs.slice(-3).map(({ args }) => args.slice(0, 2)),
    [
      ["rm", "-f"],
      ["rm", "-f"],
      ["network", "rm"],
    ],
  );
});

test("Docker readiness retries both negative health responses and transport failures", async () => {
  const { runtime, sleeps } = dockerRuntime();
  const execute = runtime.execFileSync;
  let checks = 0;
  runtime.execFileSync = (command, args, options) => {
    if (args[0] === "exec") {
      if (checks++ === 0) return "starting";
      if (checks === 2) throw new Error("container starting");
    }
    return execute(command, args, options);
  };
  let healthChecks = 0;
  runtime.fetch = async () => {
    if (healthChecks++ === 0) return { ok: false };
    if (healthChecks === 2) throw new Error("connection refused");
    return { ok: true };
  };
  await runDockerTests(runtime);
  assert.deepEqual(sleeps, [500, 500, 500, 500]);
});

test("Docker readiness timeout fails and cleans up every private resource", async () => {
  const { runtime, sleeps, runs, writes } = dockerRuntime();
  runtime.execFileSync = () => "starting";
  await assert.rejects(
    runDockerTests(runtime),
    /Disposable service did not become ready/,
  );
  assert.equal(sleeps.length, 60);
  assert.equal(writes.length, 0);
  assert.equal(runs.slice(-3).length, 3);
});

test("Docker child command failures do not write a successful receipt", async () => {
  const { runtime, writes, runs } = dockerRuntime();
  runtime.spawnSync = (command, args, options) => {
    runs.push({ command, args, options });
    return { status: 12 };
  };
  await assert.rejects(runDockerTests(runtime), /failed \(12\)/);
  assert.equal(writes.length, 0);
  assert.equal(runs.length, 4);
});

function browserRuntime({
  pageFailure = false,
  diagnosticFailure = false,
} = {}) {
  const queries = [];
  const events = [];
  const errors = [];
  const writes = [];
  const lifecycle = [];
  class Client {
    async connect() {
      lifecycle.push("connect");
    }
    async query(sql) {
      queries.push(sql);
    }
    async end() {
      lifecycle.push("end");
    }
  }
  const page = {
    setDefaultTimeout(value) {
      assert.equal(value, 15000);
    },
    on(name, callback) {
      events.push(name);
      if (name === "pageerror") callback(new Error("fixture page error"));
      if (name === "console") {
        callback({
          type: () => "info",
          text: () => "ignored informational message",
        });
        callback({ type: () => "error", text: () => "fixture console error" });
      }
    },
    async goto() {
      throw new Error("navigation failed");
    },
    async screenshot() {
      if (diagnosticFailure) throw new Error("screenshot failed");
    },
    locator(selector) {
      assert.equal(selector, "body");
      return {
        async innerText() {
          if (diagnosticFailure) throw new Error("body unavailable");
          return "failure diagnostics";
        },
      };
    },
  };
  const runtime = {
    environment: {
      DATABASE_GRAPH_TEST_ORIGIN: "http://127.0.0.1:28080",
      DATABASE_GRAPH_TEST_URL:
        "postgresql://test@localhost/database_graph_test",
      PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH: "/trusted/chromium",
    },
    Client,
    chromium: {
      async launch(options) {
        assert.deepEqual(options, {
          headless: true,
          executablePath: "/trusted/chromium",
        });
        return {
          async newPage() {
            if (pageFailure) throw new Error("new page failed");
            return page;
          },
          async close() {
            lifecycle.push("browser close");
          },
        };
      },
    },
    mkdir: async () => {},
    writeFile: async (...args) => {
      writes.push(args);
    },
    log() {},
    reportError(...args) {
      errors.push(args);
    },
  };
  return { runtime, queries, events, errors, writes, lifecycle };
}

test("browser verification refuses missing inputs and non-disposable databases before connecting", async () => {
  for (const environment of [
    {},
    { DATABASE_GRAPH_TEST_ORIGIN: "http://localhost" },
    {
      DATABASE_GRAPH_TEST_ORIGIN: "http://localhost",
      DATABASE_GRAPH_TEST_URL: "postgresql://test@localhost/production",
    },
  ]) {
    await assert.rejects(
      runBrowserTests({ environment }),
      /require a disposable database_graph_test/,
    );
  }
});

test("browser failures retain diagnostics and close browser/database resources", async () => {
  const { runtime, queries, events, errors, writes, lifecycle } =
    browserRuntime();
  await assert.rejects(runBrowserTests(runtime), /navigation failed/);
  assert.deepEqual(events, ["pageerror", "console"]);
  assert.deepEqual(errors[0], [
    "Browser application errors:",
    ["fixture page error", "fixture console error"],
  ]);
  assert.equal(writes[0][0], "artifacts/failure.txt");
  assert.equal(writes[0][1], "failure diagnostics");
  assert.match(queries[0], /CREATE SCHEMA browser_fixture/);
  assert.match(
    queries.at(-1),
    /DROP SCHEMA IF EXISTS browser_fixture CASCADE; DROP ROLE IF EXISTS graph_browser/,
  );
  assert.deepEqual(lifecycle, ["connect", "browser close", "end"]);
});

test("diagnostic collection failures never replace the original browser failure", async () => {
  const { runtime, lifecycle } = browserRuntime({ diagnosticFailure: true });
  await assert.rejects(runBrowserTests(runtime), /navigation failed/);
  assert.deepEqual(lifecycle, ["connect", "browser close", "end"]);
});

test("failure before page creation still cleans up the fixture and connection", async () => {
  const { runtime, writes, lifecycle } = browserRuntime({ pageFailure: true });
  await assert.rejects(runBrowserTests(runtime), /new page failed/);
  assert.equal(writes.length, 0);
  assert.deepEqual(lifecycle, ["connect", "browser close", "end"]);
});

test("browser geometry, theme and storage predicates measure the rendered document", async (context) => {
  const dom = new JSDOM(
    '<div class="react-flow__viewport"></div><div class="react-flow__node"></div><div class="react-flow__node"></div><div class="react-flow__node"></div>',
    { url: "http://localhost" },
  );
  const globals = {
    window: dom.window,
    document: dom.window.document,
    localStorage: dom.window.localStorage,
    sessionStorage: dom.window.sessionStorage,
    getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
  };
  const descriptors = new Map();
  for (const [name, value] of Object.entries(globals)) {
    descriptors.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true });
  }
  descriptors.set(
    "requestAnimationFrame",
    Object.getOwnPropertyDescriptor(globalThis, "requestAnimationFrame"),
  );
  context.after(() => {
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
    dom.window.close();
  });
  let frame = 0;
  Object.defineProperty(globalThis, "requestAnimationFrame", {
    configurable: true,
    value(callback) {
      frame++;
      if (frame === 3)
        dom.window.document
          .querySelector(".react-flow__viewport")
          .setAttribute("style", "transform: translate(10px,20px)");
      callback();
    },
  });
  await waitForCanvasStability();
  assert.ok(frame >= 15, "canvas must remain stable after a changing frame");
  dom.window.document.querySelector(".react-flow__viewport").remove();
  await waitForCanvasStability();
  assert.equal(isDarkTheme(), false);
  dom.window.document.documentElement.dataset.bsTheme = "dark";
  assert.equal(isDarkTheme(), true);
  assert.equal(hasNeighborhoodNodes(), true);
  dom.window.document.querySelector(".react-flow__node").remove();
  assert.equal(hasNeighborhoodNodes(), false);
  const element = dom.window.document.querySelector(".react-flow__node");
  element.style.cssText =
    "transform: translate(10px, 20px); color: rgb(1, 2, 3); background-color: rgb(4, 5, 6)";
  assert.equal(elementTransform(element), "translate(10px, 20px)");
  assert.equal(foregroundColor(element), "rgb(1, 2, 3)");
  assert.equal(backgroundColor(element), "rgb(4, 5, 6)");
  Object.defineProperty(dom.window.document.documentElement, "scrollWidth", {
    value: 2000,
    configurable: true,
  });
  assert.equal(hasHorizontalOverflow(), true);
  Object.defineProperty(dom.window.document.documentElement, "scrollWidth", {
    value: 300,
    configurable: true,
  });
  assert.equal(hasHorizontalOverflow(), false);
  setTextScale("200%");
  assert.equal(dom.window.document.documentElement.style.fontSize, "200%");
  setTextScale("");
  assert.equal(dom.window.document.documentElement.style.fontSize, "");
  assert.equal(hasStoredTestPassword(), false);
  dom.window.localStorage.setItem("invalid-password", "browser-disposable");
  assert.equal(hasStoredTestPassword(), true);
  assert.equal(sessionStorageSize(), 0);
  dom.window.sessionStorage.setItem("unexpected-state", "value");
  assert.equal(sessionStorageSize(), 1);
});

test("browser launch and connection failures release every acquired resource", async () => {
  for (const phase of ["connect", "launch", "close", "fixture"]) {
    const { runtime, lifecycle } = browserRuntime();
    const BaseClient = runtime.Client;
    runtime.Client = class extends BaseClient {
      async connect() {
        await super.connect();
        if (phase === "connect") throw new Error("connect failed");
      }
      async query(sql) {
        if (phase === "fixture" && sql.startsWith("DROP"))
          throw new Error("fixture failed");
        return super.query(sql);
      }
    };
    const launch = runtime.chromium.launch;
    runtime.chromium.launch = async (options) => {
      if (phase === "launch") throw new Error("launch failed");
      const browser = await launch(options);
      const close = browser.close;
      browser.close = async () => {
        await close();
        if (phase === "close") throw new Error("close failed");
      };
      return browser;
    };
    await assert.rejects(
      runBrowserTests(runtime),
      new RegExp(phase + " failed"),
    );
    assert.equal(lifecycle.at(-1), "end");
    assert.equal(
      lifecycle.includes("browser close"),
      phase === "close" || phase === "fixture",
    );
  }
});
