import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { HttpError, onConnectionLost, request } from "../../../web/api.js";

test("all authenticated requests report expired sessions and ended connections", async (context) => {
  const failures: HttpError[] = [];
  const unsubscribe = onConnectionLost((failure) => failures.push(failure));
  context.after(unsubscribe);
  for (const path of ["sql", "data", "schema", "databases", "database"]) {
    for (const status of [401, 503]) {
      context.mock.method(
        globalThis,
        "fetch",
        async () =>
          new Response(JSON.stringify({ message: "Sign in again." }), {
            status,
          }),
      );
      await assert.rejects(request(path, z.unknown()), HttpError);
      assert.equal(failures.at(-1)?.status, status);
      context.mock.restoreAll();
    }
  }
  assert.equal(failures.length, 10);
  unsubscribe();
  context.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(JSON.stringify({ message: "Sign in again." }), {
        status: 401,
      }),
  );
  await assert.rejects(request("sql", z.unknown()), HttpError);
  assert.equal(failures.length, 10);
});

test("login failures and ordinary query errors do not expire the editor session", async (context) => {
  const failures: HttpError[] = [];
  context.after(onConnectionLost((failure) => failures.push(failure)));
  for (const [path, status] of [
    ["login", 401],
    ["sql", 400],
    ["data", 403],
    ["schema", 409],
  ] as const) {
    context.mock.method(
      globalThis,
      "fetch",
      async () =>
        new Response(JSON.stringify({ message: "Request failed." }), {
          status,
        }),
    );
    await assert.rejects(request(path, z.unknown()), HttpError);
    context.mock.restoreAll();
  }
  assert.deepEqual(failures, []);
});

test("requests preserve transport method, credentials, cancellation and strict result validation", async (t) => {
  const calls: { input: unknown; init: RequestInit | undefined }[] = [];
  let response = Response.json({ count: 2 });
  t.mock.method(
    globalThis,
    "fetch",
    async (input: unknown, init?: RequestInit) => {
      calls.push({ input, init });
      return response;
    },
  );
  const schema = z.strictObject({ count: z.number().int() });
  const controller = new AbortController();
  assert.deepEqual(
    await request("schema", schema, undefined, controller.signal),
    { count: 2 },
  );
  assert.deepEqual(calls[0], {
    input: "/api/schema",
    init: {
      method: "GET",
      credentials: "same-origin",
      headers: {},
      signal: controller.signal,
    },
  });
  response = new Response(null, { status: 204 });
  assert.equal(await request("logout", z.null(), {}), null);
  assert.deepEqual(calls[1], {
    input: "/api/logout",
    init: {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-Database-Graph-Request": "1",
      },
      body: "{}",
    },
  });
  response = Response.json({ count: "invalid" });
  await assert.rejects(request("schema", schema), z.ZodError);
});

test("malformed error responses get a safe fallback and unknown failures get useful messages", async (t) => {
  const { message } = await import("../../../web/api.js");
  for (const response of [
    new Response("not JSON", { status: 400 }),
    Response.json({ detail: "private" }, { status: 400 }),
  ]) {
    t.mock.method(globalThis, "fetch", async () => response);
    await assert.rejects(request("sql", z.unknown()), {
      message: "The server could not complete the request.",
      status: 400,
    });
    t.mock.restoreAll();
  }
  assert.equal(
    message(new Error("Database unavailable")),
    "Database unavailable",
  );
  assert.equal(message(null), "Something went wrong. Try again.");
});
