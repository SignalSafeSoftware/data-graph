import { test } from "node:test";
import assert from "node:assert/strict";
import {
  loadColumnSettings,
  saveColumnSettings,
} from "../../../web/columnSettings.js";
import { tableColumnLayout } from "../../../web/tableViewPreferences.js";
test("column settings retain names, aliases, visibility, size modes and order independently for each table", () => {
  const old = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    },
  });
  try {
    const columns = [
      {
        name: "name",
        shown: true,
        alias: "Display name",
        sizing: "auto" as const,
        width: 240,
      },
      {
        name: "id",
        shown: false,
        alias: "",
        sizing: "fixed" as const,
        width: 150,
      },
      {
        name: "notes",
        shown: true,
        alias: "Notes",
        sizing: "fill" as const,
        width: 300,
      },
    ];
    saveColumnSettings("table-a", columns);
    assert.deepEqual(
      loadColumnSettings("table-a", ["id", "name", "notes"]),
      columns,
    );
    assert.deepEqual(loadColumnSettings("table-b", ["id"]), [
      { name: "id", shown: true, alias: "", sizing: "fill", width: 200 },
    ]);
    assert.equal(
      loadColumnSettings("table-b", ["id"], "auto")[0]?.sizing,
      "auto",
    );
    assert.deepEqual(
      loadColumnSettings("table-a", ["id", "name", "notes"], "auto"),
      columns,
    );
    tableColumnLayout("table-a").write([
      { column: "id", width: 180, sizing: "fixed" },
      { column: "name", width: 240, sizing: "auto" },
    ]);
    assert.equal(loadColumnSettings("table-a", ["id", "name"])[0]?.width, 180);
    assert.deepEqual(loadColumnSettings("table-a", ["new"]), [
      { name: "new", shown: true, alias: "", sizing: "fill", width: 200 },
    ]);
    values.set("table-a:aliases", "invalid");
    assert.equal(loadColumnSettings("table-a", ["name"])[0]?.alias, "");
    assert.equal(values.get("table-a:aliases"), "invalid");
  } finally {
    if (old) Object.defineProperty(globalThis, "localStorage", old);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});

test("legacy widths imply fixed sizing and storage failures do not prevent applying columns", () => {
  const old = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) =>
        key.endsWith(":layout")
          ? JSON.stringify([{ column: "id", width: 180 }])
          : null,
      setItem: () => {
        throw new Error("quota");
      },
    },
  });
  try {
    const columns = loadColumnSettings("table", ["id"]);
    assert.equal(columns[0]?.sizing, "fixed");
    assert.equal(columns[0]?.width, 180);
    assert.doesNotThrow(() => saveColumnSettings("table", columns));
  } finally {
    if (old) Object.defineProperty(globalThis, "localStorage", old);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
