import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../../../server/app.js";
test("unauthenticated requests cannot read metadata; login is strict and requires same-origin proof", async () => {
  const app = await createApp({ publicDirectory: "/nonexistent" });
  try {
    assert.equal((await app.inject({ url: "/api/schema" })).statusCode, 401);
    assert.equal((await app.inject({ url: "/api/databases" })).statusCode, 401);
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/api/database",
          headers: { "x-database-graph-request": "1" },
          payload: { database: "example" },
        })
      ).statusCode,
      401,
    );
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/api/database",
          headers: { "x-database-graph-request": "1" },
          payload: { database: "example", password: "forbidden" },
        })
      ).statusCode,
      400,
    );
    const session = await app.inject({ url: "/api/session" });
    assert.deepEqual(session.json(), {
      connection: null,
      defaultServer: "localhost",
    });
    assert.equal(session.headers["cache-control"], "no-store");
    const payload = {
      adapter: "postgresql",
      host: "db",
      port: 5432,
      database: "db",
      username: "user",
      password: "hidden",
      tls: "disable",
    };
    assert.equal(
      (await app.inject({ method: "POST", url: "/api/login", payload }))
        .statusCode,
      403,
    );
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/api/login",
          headers: {
            "x-database-graph-request": "1",
            origin: "https://untrusted.example",
          },
          payload,
        })
      ).statusCode,
      403,
    );
    for (const bad of [
      { ...payload, extra: true },
      { ...payload, adapter: "unsupported" },
      { ...payload, adapter: null },
      { ...payload, port: "5432" },
      { ...payload, host: "db?password=hidden" },
    ]) {
      const response = await app.inject({
        method: "POST",
        url: "/api/login",
        headers: { "x-database-graph-request": "1" },
        payload: bad,
      });
      assert.equal(response.statusCode, 400);
      assert.ok(!response.body.includes("hidden"));
    }
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/api/logout",
          headers: { "x-database-graph-request": "1" },
          payload: {},
        })
      ).statusCode,
      204,
    );
  } finally {
    await app.close();
  }
});

test("login accepts an omitted or empty database while retaining strict database validation", async () => {
  const app = await createApp({ publicDirectory: "/nonexistent" });
  const payload = {
    adapter: "postgresql",
    host: "127.0.0.1",
    port: 1,
    username: "user",
    password: "",
    tls: "disable",
  };
  try {
    for (const database of [undefined, ""]) {
      const response = await app.inject({
        method: "POST",
        url: "/api/login",
        headers: { "x-database-graph-request": "1" },
        payload: {
          ...payload,
          ...(database === undefined ? {} : { database }),
        },
      });
      assert.equal(response.statusCode, 401);
    }
    for (const database of [null, false, 42, "x".repeat(129)]) {
      const response = await app.inject({
        method: "POST",
        url: "/api/login",
        headers: { "x-database-graph-request": "1" },
        payload: { ...payload, database },
      });
      assert.equal(response.statusCode, 400);
    }
  } finally {
    await app.close();
  }
});

test("request security hooks stop blocked requests and preserve synchronous endpoint responses", async () => {
  const app = await createApp({
    publicDirectory: "/nonexistent",
    defaultServer: "test-server",
  });
  let handled = 0;
  app.addHook("preHandler", (_request, _reply, done) => {
    handled++;
    done();
  });
  try {
    const health = await app.inject({ url: "/api/health" });
    assert.equal(health.statusCode, 200);
    assert.deepEqual(health.json(), { status: "ok" });
    const session = await app.inject({ url: "/api/session" });
    assert.equal(session.statusCode, 200);
    assert.deepEqual(session.json(), {
      connection: null,
      defaultServer: "test-server",
    });
    assert.equal(handled, 2);
    const blocked = await app.inject({
      method: "POST",
      url: "/api/logout",
      payload: {},
    });
    assert.equal(blocked.statusCode, 403);
    assert.deepEqual(blocked.json(), {
      message: "Request origin could not be verified.",
    });
    assert.equal(blocked.headers["cache-control"], "no-store");
    assert.equal(handled, 2);
    const allowed = await app.inject({
      method: "POST",
      url: "/api/logout",
      headers: { "x-database-graph-request": "1" },
      payload: {},
    });
    assert.equal(allowed.statusCode, 204);
    assert.equal(handled, 3);
  } finally {
    await app.close();
  }
});
