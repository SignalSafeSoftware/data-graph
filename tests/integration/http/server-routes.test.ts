import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { connect } from "node:net";
import { once } from "node:events";
import { Client } from "pg";
import { createApp } from "../../../server/app.js";
import { metadataAdapters } from "../../../server/database/registry.js";
import { Sessions } from "../../../server/sessions.js";
import type { Session } from "../../../server/sessions.js";
import { fixture, table } from "../../support/fixtures.js";
const headers = { "x-database-graph-request": "1" };
function session(): Session {
  return {
    client: {
      connect: async () => {},
      end: async () => {},
      on: () => {},
      query: async () => ({ rows: [] }),
    },
    connection: fixture.connection,
    login: { ...fixture.connection, password: "test" },
    expiresAt: Date.now() + 60000,
    busy: false,
  };
}

test("authenticated endpoints reject concurrent work before opening another connection", async (context) => {
  const value = session();
  value.busy = true;
  context.mock.method(Sessions.prototype, "get", () => value);
  const app = await createApp({ publicDirectory: "/nonexistent" });
  context.after(() => app.close());
  for (const [method, url, payload] of [
    ["GET", "/api/schema", undefined],
    ["GET", "/api/databases", undefined],
    ["POST", "/api/database", { database: "other" }],
    ["POST", "/api/compare", { database: "other" }],
    ["POST", "/api/sql", { sql: "SELECT 1" }],
    [
      "POST",
      "/api/data",
      {
        tableId: "t",
        columns: ["id"],
        filters: [],
        sort: [],
        offset: 0,
        limit: 25,
      },
    ],
  ] as const) {
    const response = await app.inject({
      method,
      url,
      headers,
      ...(payload ? { payload } : {}),
    });
    assert.equal(response.statusCode, 409, url);
    assert.match(
      response.json<{ message: string }>().message,
      /already running|request is running/,
    );
    assert.equal(value.busy, true);
  }
});

test("schema connection loss clears its session and data failures release the busy flag", async (context) => {
  const value = session();
  context.mock.method(Sessions.prototype, "get", () => value);
  const removed: string[] = [];
  context.mock.method(Sessions.prototype, "remove", async (id: string) => {
    removed.push(id);
  });
  context.mock.method(metadataAdapters.postgresql, "readGraph", async () => {
    throw new Error("secret driver details");
  });
  const app = await createApp({ publicDirectory: "/nonexistent" });
  context.after(() => app.close());
  const schema = await app.inject({
    url: "/api/schema",
    cookies: { database_graph_session: "expired" },
  });
  assert.equal(schema.statusCode, 503);
  assert.deepEqual(removed, ["expired"]);
  assert.match(
    String(schema.headers["set-cookie"]),
    /Max-Age=0|Expires=Thu, 01 Jan 1970/,
  );
  assert.equal(value.busy, false);
  const data = await app.inject({
    method: "POST",
    url: "/api/data",
    headers,
    payload: {
      tableId: "t",
      columns: ["id"],
      filters: [],
      sort: [],
      offset: 0,
      limit: 25,
    },
  });
  assert.equal(data.statusCode, 400);
  assert.ok(!data.body.includes("secret"));
  assert.equal(value.busy, false);
});

test("comparison failures preserve the current session and always close the probe", async (context) => {
  const value = session();
  context.mock.method(Sessions.prototype, "get", () => value);
  let ended = 0;
  context.mock.method(Client.prototype, "connect", async () => {});
  context.mock.method(Client.prototype, "end", async () => {
    ended++;
    throw new Error("already ended");
  });
  context.mock.method(
    metadataAdapters.postgresql,
    "readConnection",
    async () => {
      throw new Error("connection failed");
    },
  );
  const app = await createApp({ publicDirectory: "/nonexistent" });
  context.after(() => app.close());
  const response = await app.inject({
    method: "POST",
    url: "/api/compare",
    headers,
    payload: { database: "other" },
  });
  assert.equal(response.statusCode, 422);
  assert.equal(value.busy, false);
  assert.equal(ended, 1);
  assert.equal(value.connection.database, fixture.connection.database);
});

test("SQL route sanitizes empty and non-Error failures and bounds driver messages", async (context) => {
  const value = session();
  context.mock.method(Sessions.prototype, "get", () => value);
  const connect = context.mock.method(
    Client.prototype,
    "connect",
    async () => {},
  );
  let ended = 0;
  context.mock.method(Client.prototype, "end", async () => {
    ended++;
  });
  const app = await createApp({ publicDirectory: "/nonexistent" });
  context.after(() => app.close());
  for (const failure of [
    new Error(""),
    "not an Error",
    new Error("x".repeat(1200)),
  ]) {
    connect.mock.mockImplementation(async () => {
      throw failure;
    });
    const response = await app.inject({
      method: "POST",
      url: "/api/sql",
      headers,
      payload: { sql: "SELECT 1" },
    });
    assert.equal(response.statusCode, 400);
    assert.equal(
      response.json<{ message: string }>().message,
      failure instanceof Error && failure.message
        ? "x".repeat(1000)
        : "Unable to execute this read-only query.",
    );
    assert.equal(value.busy, false);
  }
  assert.equal(ended, 3);
});

test("login reports the TLS requirement without leaking driver details and invalidates disconnected sessions", async (context) => {
  const connect = context.mock.method(
    Client.prototype,
    "connect",
    async () => {},
  );
  context.mock.method(Client.prototype, "end", async () => {});
  context.mock.method(
    metadataAdapters.postgresql,
    "readConnection",
    async () => fixture.connection,
  );
  context.mock.method(
    metadataAdapters.postgresql,
    "readGraph",
    async () => fixture,
  );
  const removed: string[] = [];
  context.mock.method(Sessions.prototype, "remove", async (id: string) => {
    removed.push(id);
  });
  const listeners: ((error: Error) => void)[] = [];
  context.mock.method(
    Client.prototype,
    "on",
    function (this: Client, event: string, listener: (error: Error) => void) {
      if (event === "error") listeners.push(listener);
      return this;
    },
  );
  const app = await createApp({
    publicDirectory: "/nonexistent",
    secureCookies: true,
  });
  context.after(() => app.close());
  const payload = {
    adapter: "postgresql",
    host: "db",
    port: 5432,
    database: "example",
    username: "reader",
    password: "test",
    tls: "disable",
  };
  connect.mock.mockImplementation(async () => {
    for (const listener of listeners) listener(new Error("early disconnect"));
    throw Object.assign(new Error("private"), {
      code: "PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED",
    });
  });
  const failed = await app.inject({
    method: "POST",
    url: "/api/login",
    headers: { ...headers, origin: "https://localhost:80" },
    payload,
  });
  assert.equal(failed.statusCode, 401);
  assert.match(failed.body, /requires a secure connection/);
  assert.ok(!failed.body.includes("private"));
  connect.mock.mockImplementation(async () => {});
  const login = await app.inject({
    method: "POST",
    url: "/api/login",
    headers,
    payload,
    cookies: { database_graph_session: "previous" },
  });
  assert.equal(login.statusCode, 200);
  assert.match(String(login.headers["set-cookie"]), /Secure/);
  for (const listener of listeners) listener(new Error("late disconnect"));
  assert.notEqual(removed[0], "previous");
  assert.equal(removed.length, 1);
});

test("HTTP boundary serves static assets, same-origin requests, HEAD, rate limits and generic failures", async (context) => {
  const directory = await mkdtemp(join(tmpdir(), "data-graph-http-"));
  await writeFile(join(directory, "index.html"), "<h1>Data Graph</h1>");
  const app = await createApp({ publicDirectory: directory });
  app.get("/test-error", () => {
    throw new Error("secret");
  });
  context.after(async () => {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  });
  assert.equal((await app.inject({ url: "/" })).body, "<h1>Data Graph</h1>");
  assert.equal(
    (await app.inject({ method: "HEAD", url: "/api/health" })).statusCode,
    200,
  );
  assert.equal(
    (
      await app.inject({
        method: "POST",
        url: "/api/logout",
        headers: { ...headers, origin: "http://localhost:80" },
        payload: {},
      })
    ).statusCode,
    204,
  );
  const failed = await app.inject({ url: "/test-error" });
  assert.equal(failed.statusCode, 500);
  assert.deepEqual(failed.json(), {
    message: "The request could not be completed.",
  });
  for (let index = 0; index < 10; index++)
    await app.inject({
      method: "POST",
      url: "/api/login",
      headers,
      payload: {},
    });
  const throttled = await app.inject({
    method: "POST",
    url: "/api/login",
    headers,
    payload: {},
  });
  assert.equal(throttled.statusCode, 429);
  assert.deepEqual(throttled.json(), {
    message: "Too many requests. Try again shortly.",
  });
});

test("data endpoint returns driver rows using the authenticated catalog", async (context) => {
  const value = session();
  context.mock.method(Sessions.prototype, "get", () => value);
  context.mock.method(metadataAdapters.postgresql, "readGraph", async () => ({
    ...fixture,
    tables: [table("t", "records")],
  }));
  context.mock.method(value.client, "query", async () => ({
    rows: [{ cell_0: "1" }],
  }));
  const app = await createApp({ publicDirectory: "/nonexistent" });
  context.after(() => app.close());
  const response = await app.inject({
    method: "POST",
    url: "/api/data",
    headers,
    payload: {
      tableId: "t",
      columns: ["id"],
      filters: [],
      sort: [],
      offset: 0,
      limit: 25,
    },
  });
  assert.equal(response.statusCode, 200);
  assert.deepEqual((await app.inject({ url: "/api/session" })).json(), {
    connection: fixture.connection,
    defaultServer: "localhost",
  });
  assert.deepEqual(response.json<{ rows: string[][] }>().rows, [["1"]]);
  assert.equal(value.busy, false);
});

test("periodic session maintenance sweeps expired sessions and stops when the app closes", async (context) => {
  context.mock.timers.enable({ apis: ["setInterval"] });
  let swept = 0;
  context.mock.method(Sessions.prototype, "sweep", async () => {
    swept++;
  });
  const app = await createApp({ publicDirectory: "/nonexistent" });
  context.after(() => app.close());
  context.mock.timers.tick(60000);
  assert.equal(swept, 1);
  await app.close();
  context.mock.timers.tick(60000);
  assert.equal(swept, 1);
});

test("SQL failure responses wait for connection cleanup and release session busy state", async (context) => {
  const value = session();
  context.mock.method(Sessions.prototype, "get", () => value);
  context.mock.method(Client.prototype, "connect", async () => {
    throw new Error("query refused");
  });
  let finishClose = () => {};
  let notifyCloseStarted = () => {};
  const closing = new Promise<void>((resolve) => {
    finishClose = resolve;
  });
  const closeStarted = new Promise<void>((resolve) => {
    notifyCloseStarted = resolve;
  });
  context.mock.method(Client.prototype, "end", async () => {
    notifyCloseStarted();
    await closing;
  });
  const app = await createApp({ publicDirectory: "/nonexistent" });
  context.after(() => app.close());
  let responded = false;
  app.addHook("onSend", async () => {
    responded = true;
    assert.equal(value.busy, false);
  });
  const response = app.inject({
    method: "POST",
    url: "/api/sql",
    headers,
    payload: { sql: "SELECT 1" },
  });
  await closeStarted;
  assert.equal(value.busy, true);
  assert.equal(responded, false);
  finishClose();
  assert.equal((await response).statusCode, 400);
  assert.equal(value.busy, false);
  assert.equal(responded, true);
});

test("a request without a Host header cannot supply an untrusted origin", async (context) => {
  const app = await createApp({ publicDirectory: "/nonexistent" });
  context.after(() => app.close());
  await app.listen({ host: "127.0.0.1", port: 0 });
  const address = app.server.address();
  assert.ok(address && typeof address !== "string");
  const socket = connect({ host: "127.0.0.1", port: address.port });
  context.after(() => socket.destroy());
  const chunks: Buffer[] = [];
  socket.on("data", (chunk: Buffer) => chunks.push(chunk));
  const ended = once(socket, "end");
  socket.write(
    "POST /api/logout HTTP/1.0\r\nOrigin: https://untrusted.example\r\nX-Database-Graph-Request: 1\r\nContent-Length: 2\r\nContent-Type: application/json\r\n\r\n{}",
  );
  await ended;
  assert.match(Buffer.concat(chunks).toString(), /403 Forbidden/);
});
