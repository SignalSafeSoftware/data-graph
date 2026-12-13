import assert from "node:assert/strict";
import { test } from "node:test";
import {
  connectionKey,
  emptyLibrary,
  LIBRARY_KEY,
  readLibrary,
  writeLibrary,
} from "../../../web/workspaces.js";
import { fixture } from "../../support/fixtures.js";

test("a missing library starts empty and current libraries are read without rewriting storage", () => {
  let raw: string | null = null;
  let writes = 0;
  const store = {
    getItem: (key: string) => {
      assert.equal(key, LIBRARY_KEY);
      return raw;
    },
    setItem: () => {
      writes++;
    },
  };
  assert.deepEqual(readLibrary(store), emptyLibrary());
  raw = JSON.stringify(emptyLibrary());
  assert.deepEqual(readLibrary(store), emptyLibrary());
  assert.equal(writes, 0);
});

test("oversized valid catalog snapshots fail before changing local storage", () => {
  const graph = {
    ...fixture,
    tables: [],
    objects: [
      {
        id: "large",
        kind: "function" as const,
        schema: "public",
        name: "large",
        identity: "large()",
        tableId: null,
        definition: "x".repeat(8_000_000),
        attributes: [],
        policy: null,
      },
    ],
  };
  let writes = 0;
  assert.throws(
    () =>
      writeLibrary(
        {
          getItem: () => null,
          setItem: () => {
            writes++;
          },
        },
        {
          ...emptyLibrary(),
          snapshots: [{ id: "snapshot", name: "Large", graph }],
        },
      ),
    /exceeds 8 MB/,
  );
  assert.equal(writes, 0);
});

test("connection identity includes every non-secret connection property", () => {
  const connection = fixture.connection;
  assert.deepEqual(JSON.parse(connectionKey(connection)), [
    connection.adapter,
    connection.host,
    connection.port,
    connection.database,
    connection.username,
    connection.tls,
  ]);
});
