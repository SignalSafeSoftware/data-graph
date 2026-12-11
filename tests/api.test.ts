import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { HttpError, onConnectionLost, request } from "../web/api.js";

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
