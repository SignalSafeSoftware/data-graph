import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "pg";
import { Sessions, SESSION_TTL_MS } from "../../../server/sessions.js";
import { fixture } from "../../support/fixtures.js";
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

test("a validated replacement reuses its bounded slot and releases only the replaced connection", async () => {
  const sessions = new Sessions(() => 0);
  const ended: number[] = [];
  const client = (index: number) => ({
    connect: async () => {},
    query: async () => ({ rows: [] }),
    on: () => {},
    end: async () => {
      ended.push(index);
      if (index === 0) throw new Error("ended");
    },
  });
  const login = { ...fixture.connection, password: "test" };
  const ids = Array.from({ length: 32 }, (_, index) =>
    sessions.add(client(index), fixture.connection, login),
  );
  const first = ids[0];
  assert.ok(first);
  const replacement = await sessions.replace(
    first,
    client(32),
    fixture.connection,
    login,
  );
  assert.equal(sessions.get(first), undefined);
  assert.ok(sessions.get(replacement));
  assert.deepEqual(ended, [0]);
  await assert.rejects(
    sessions.replace("missing", client(33), fixture.connection, login),
    /capacity/,
  );
  await assert.rejects(
    sessions.replace(undefined, client(34), fixture.connection, login),
    /capacity/,
  );
  assert.ok(sessions.get(replacement));
  assert.deepEqual(ended, [0]);
  await sessions.close();
  assert.equal(ended.length, 33);
  const fresh = await sessions.replace(
    undefined,
    client(35),
    fixture.connection,
    login,
  );
  assert.ok(sessions.get(fresh));
  await sessions.close();
  assert.equal(ended.at(-1), 35);
});

test("replacement ownership handles a disconnect while the previous connection is still closing", async () => {
  const sessions = new Sessions();
  const login = { ...fixture.connection, password: "test" };
  let finishClose = () => {};
  const pendingClose = new Promise<void>((resolve) => {
    finishClose = resolve;
  });
  let disconnected: (error: Error) => void = () => {};
  let oldClosed = 0,
    newClosed = 0;
  const previous = sessions.add(
    {
      connect: async () => {},
      query: async () => ({ rows: [] }),
      on: () => {},
      end: async () => {
        oldClosed++;
        await pendingClose;
      },
    },
    fixture.connection,
    login,
  );
  const replacement = sessions.replace(
    previous,
    {
      connect: async () => {},
      query: async () => ({ rows: [] }),
      on: (_event, listener) => {
        disconnected = listener;
      },
      end: async () => {
        newClosed++;
      },
    },
    fixture.connection,
    login,
  );
  disconnected(new Error("connection ended during replacement"));
  finishClose();
  const id = await replacement;
  assert.equal(sessions.get(id), undefined);
  assert.equal(sessions.get(previous), undefined);
  await sessions.close();
  assert.equal(oldClosed, 1);
  assert.equal(newClosed, 1);
});

test("replacement at 31 sessions, repeated replacement and expired IDs preserve bounded ownership", async () => {
  let now = 0;
  const sessions = new Sessions(() => now);
  const closed: number[] = [];
  const client = (index: number) => ({
    connect: async () => {},
    query: async () => ({ rows: [] }),
    on: () => {},
    end: async () => {
      closed.push(index);
    },
  });
  const login = { ...fixture.connection, password: "test" };
  const ids = Array.from({ length: 31 }, (_, index) =>
    sessions.add(client(index), fixture.connection, login),
  );
  const previous = ids[0];
  assert.ok(previous);
  const first = await sessions.replace(
    previous,
    client(31),
    fixture.connection,
    login,
  );
  const second = await sessions.replace(
    first,
    client(32),
    fixture.connection,
    login,
  );
  assert.deepEqual(closed, [0, 31]);
  assert.equal(sessions.get(first), undefined);
  assert.ok(sessions.get(second));
  now = SESSION_TTL_MS;
  assert.equal(sessions.get(second), undefined);
  const fresh = await sessions.replace(
    second,
    client(33),
    fixture.connection,
    login,
  );
  assert.ok(sessions.get(fresh));
  await sessions.close();
  assert.equal(closed.length, 34);
  assert.equal(new Set(closed).size, 34);
});
