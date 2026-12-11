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
