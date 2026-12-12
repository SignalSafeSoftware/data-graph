import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "pg";
import { Sessions, SESSION_TTL_MS } from "../server/sessions.js";
import { fixture } from "./fixtures.js";
test("session IDs are opaque and expired connections are removed", async () => {
  let now = 0;
  const sessions = new Sessions(() => now);
  const id = sessions.add(new Client(), fixture.connection, {
    ...fixture.connection,
    password: "test",
  });
  assert.match(id, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(sessions.get(id)?.connection.username, "reader");
  now = SESSION_TTL_MS + 1;
  assert.equal(sessions.get(id), undefined);
  assert.equal(sessions.get("made-up"), undefined);
  await sessions.close();
});

test("session capacity, sliding expiration and sweeping close each connection exactly once", async () => {
  let now = 0;
  const sessions = new Sessions(() => now);
  const ended: number[] = [];
  const clients = Array.from({ length: 33 }, (_, index) => ({
    connect: async () => {},
    query: async () => ({ rows: [] }),
    on: () => {},
    end: async () => {
      ended.push(index);
      if (index === 0) throw new Error("already disconnected");
    },
  }));
  const login = { ...fixture.connection, password: "test" };
  const ids = clients
    .slice(0, 32)
    .map((client) => sessions.add(client, fixture.connection, login));
  const excessClient = clients[32];
  assert.ok(excessClient);
  assert.throws(
    () => sessions.add(excessClient, fixture.connection, login),
    /capacity/,
  );
  assert.equal(sessions.get(undefined), undefined);
  now = SESSION_TTL_MS - 1;
  assert.ok(sessions.get(ids[0]));
  now = SESSION_TTL_MS;
  await sessions.sweep();
  assert.equal(ended.length, 31);
  assert.ok(sessions.get(ids[0]));
  assert.equal(sessions.get(ids[1]), undefined);
  now += SESSION_TTL_MS;
  await sessions.sweep();
  await sessions.remove("missing");
  await sessions.close();
  assert.equal(new Set(ended).size, 32);
  assert.equal(ended.length, 32);
});
