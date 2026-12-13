import { test } from "node:test";
import assert from "node:assert/strict";
import { foreignKeyColumns } from "../../../web/columnKeys.js";
import { fixture } from "../../support/fixtures.js";

test("foreign-key icons include composite referencing columns, including primary keys, without marking referenced columns", () => {
  assert.deepEqual(foreignKeyColumns(fixture, "2"), ["owner_id", "id"]);
  assert.deepEqual(foreignKeyColumns(fixture, "1"), []);
  assert.deepEqual(foreignKeyColumns({ ...fixture, tables: [] }, "2"), [
    "owner_id",
    "id",
  ]);
  assert.deepEqual(
    foreignKeyColumns(
      {
        ...fixture,
        foreignKeys: [...fixture.foreignKeys, ...fixture.foreignKeys],
      },
      "2",
    ),
    ["owner_id", "id"],
  );
});
