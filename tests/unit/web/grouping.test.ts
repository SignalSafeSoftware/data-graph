import { createNodes } from "../../../web/graph.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  defaultGrouping,
  groupingSchema,
  groupingStorageKey,
  tableGroups,
  tableGroupColors,
  hiddenGroupTableIds,
  displayTableName,
  displayTablePath,
} from "../../../web/grouping.js";
import { fixture } from "../../support/fixtures.js";

test("prefix groups use longest matches and preserve every table once", () => {
  const base = fixture.tables[0];
  assert.ok(base);
  const tables = [
    { ...base, id: "a", name: "content_course_step" },
    { ...base, id: "b", name: "content_lesson" },
    { ...base, id: "c", name: "unmatched_table" },
    { ...base, id: "d", name: "other" },
  ];
  const groups = tableGroups(tables, {
    enabled: true,
    rules: [
      { prefix: "content_", label: "Content" },
      { prefix: "content_course_", label: "Courses" },
      { prefix: "unmatched", label: "Custom" },
    ],
  });
  assert.deepEqual(
    groups.map((g) => [g.label, g.tables.map((t) => t.id)]),
    [
      ["Content", ["b"]],
      ["Courses", ["a"]],
      ["Custom", ["c"]],
      ["Other tables", ["d"]],
    ],
  );
  assert.equal(new Set(groups.map((g) => g.key)).size, groups.length);
  assert.equal(
    tableGroups(tables, { enabled: false, rules: [] })[0]?.tables,
    tables,
  );
});
test("default rules infer prefixes in canonical order, and editable rules reject ambiguous or empty prefixes", () => {
  const base = fixture.tables[0];
  assert.ok(base);
  assert.deepEqual(
    defaultGrouping([
      { ...base, name: "content_course" },
      { ...base, name: "content_lesson" },
      { ...base, name: "account_session" },
      { ...base, name: "Zebra_item" },
      { ...base, name: "standalone" },
    ]).rules,
    [
      { prefix: "Zebra_", label: "Zebra" },
      { prefix: "account_", label: "Account" },
      { prefix: "content_", label: "Content" },
    ],
  );
  for (const rules of [
    [{ prefix: "", label: "Empty" }],
    [
      { prefix: "content_", label: "A" },
      { prefix: "content_", label: "B" },
    ],
    [{ prefix: "valid_", label: " " }],
  ])
    assert.equal(
      groupingSchema.safeParse({ enabled: true, rules }).success,
      false,
    );
  assert.equal(
    groupingStorageKey(fixture.connection) ===
      groupingStorageKey({
        ...fixture.connection,
        database: "another_database",
      }),
    false,
  );
});

test("group visibility follows longest-prefix membership without losing table identities", () => {
  const base = fixture.tables[0];
  assert.ok(base);
  const tables = [
    { ...base, id: "a", name: "content_course_a" },
    { ...base, id: "b", name: "content_b" },
    { ...base, id: "c", name: "other" },
  ];
  const grouping = {
    enabled: true,
    rules: [
      { prefix: "content_", label: "Content" },
      { prefix: "content_course_", label: "Courses" },
    ],
  };
  assert.deepEqual(
    [...hiddenGroupTableIds(tables, grouping, new Set(["prefix:content_"]))],
    ["b"],
  );
  assert.deepEqual(
    [
      ...hiddenGroupTableIds(
        tables,
        grouping,
        new Set(["prefix:content_course_", "other"]),
      ),
    ],
    ["a", "c"],
  );
  assert.equal(hiddenGroupTableIds(tables, grouping, new Set()).size, 0);
  assert.equal(
    hiddenGroupTableIds(
      tables,
      { ...grouping, enabled: false },
      new Set(["prefix:content_"]),
    ).size,
    0,
  );
});

test("contextual names remove only their longest matching group prefix and preserve identifiers", () => {
  const base = fixture.tables[0];
  assert.ok(base);
  const table = { ...base, name: "content_course_attempt" };
  const grouping = {
    enabled: true,
    rules: [
      { prefix: "content_", label: "Content" },
      { prefix: "content_course_", label: "Courses" },
    ],
  };
  assert.equal(displayTableName(table, grouping), "attempt");
  assert.equal(displayTablePath(table, grouping), "Courses / attempt");
  assert.equal(
    displayTablePath(table, { ...grouping, enabled: false }),
    table.name,
  );
  assert.equal(
    displayTableName(table, { ...grouping, enabled: false }),
    table.name,
  );
  assert.equal(
    displayTableName({ ...table, name: "unmatched" }, grouping),
    "unmatched",
  );
  assert.equal(
    displayTableName({ ...table, name: "content_" }, grouping),
    "content_",
  );
  assert.equal(table.name, "content_course_attempt");
});

test("group colors use the longest prefix independently of grouping layout and remain optional", () => {
  const grouping = groupingSchema.parse({
    enabled: false,
    colorTables: true,
    rules: [
      {
        prefix: "content_",
        label: "Content",
        background: "primary",
        foreground: "light",
      },
      { prefix: "content_course", label: "Courses", background: "warning" },
    ],
  });
  assert.deepEqual(tableGroupColors("content_course", grouping), {
    background: "var(--bs-warning)",
    foreground: "#000000",
  });
  assert.deepEqual(tableGroupColors("content_lesson", grouping), {
    background: "var(--bs-primary)",
    foreground: "var(--bs-light)",
  });
  assert.deepEqual(tableGroupColors("other", grouping), {});
  assert.deepEqual(
    tableGroupColors("content_course", { ...grouping, colorTables: false }),
    {},
  );
  assert.equal(
    groupingSchema.safeParse({
      enabled: true,
      rules: [{ prefix: "content_", label: "Content", background: "red" }],
    }).success,
    false,
  );
  assert.equal(
    groupingSchema.safeParse({
      enabled: true,
      rules: [
        {
          prefix: "content_",
          label: "Content",
          background: "",
          foreground: "",
        },
      ],
    }).success,
    true,
  );
});

test("changing group colors preserves canvas layout keys and positions", () => {
  const grouping = defaultGrouping(fixture.tables);
  const colored = groupingSchema.parse({
    ...grouping,
    colorTables: true,
    rules: grouping.rules.map((rule) => ({
      ...rule,
      background: "primary",
      foreground: "light",
    })),
  });
  for (const orientation of ["grid", "rows", "columns"] as const) {
    const before = createNodes(fixture.tables, fixture, grouping, orientation);
    const after = createNodes(fixture.tables, fixture, colored, orientation);
    assert.deepEqual(
      after.map((node) => [node.id, node.position, node.data.layoutKey]),
      before.map((node) => [node.id, node.position, node.data.layoutKey]),
    );
  }
});

test("disabled groups do not match, color or strip table names", () => {
  const base = fixture.tables[0];
  assert.ok(base);
  const grouping = groupingSchema.parse({
    enabled: true,
    colorTables: true,
    rules: [
      {
        prefix: "content_",
        label: "Content",
        enabled: false,
        background: "primary",
      },
    ],
  });
  assert.deepEqual(tableGroupColors("content_course", grouping), {});
  assert.equal(
    displayTableName({ ...base, name: "content_course" }, grouping),
    "content_course",
  );
  assert.equal(
    tableGroups([{ ...base, name: "content_course" }], grouping)[0]?.key,
    "other",
  );
});
test("stored hex color preferences convert to the Bootstrap palette", () => {
  const parsed = groupingSchema.parse({
    enabled: true,
    rules: [
      {
        prefix: "content_",
        label: "Content",
        background: "#0d6efd",
        foreground: "#ffffff",
      },
    ],
  });
  assert.equal(parsed.rules[0]?.background, "primary");
  assert.equal(parsed.rules[0]?.foreground, "light");
});

test("coloring groups assigns a visible Bootstrap fallback without overriding selected colors", () => {
  const grouping = groupingSchema.parse({
    enabled: false,
    colorTables: true,
    rules: [
      { prefix: "content_", label: "Content" },
      {
        prefix: "workspace_",
        label: "Workspace",
        background: "",
        foreground: "dark",
      },
    ],
  });
  assert.deepEqual(tableGroupColors("content_course", grouping), {
    background: "var(--bs-primary)",
    foreground: "#ffffff",
  });
  assert.deepEqual(tableGroupColors("workspace_setting", grouping), {
    background: "var(--bs-secondary)",
    foreground: "var(--bs-dark)",
  });
});

test("group preferences migrate normalized colors and recover from missing, invalid or inaccessible storage", async () => {
  const { loadGrouping, saveGrouping } =
    await import("../../../web/grouping.js");
  const old = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  let stored: string | null = null;
  let fail = false;
  let writes = 0;
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: () => {
        if (fail) throw new Error("blocked");
        return stored;
      },
      setItem: (_key: string, value: string) => {
        if (fail) throw new Error("quota");
        stored = value;
        writes++;
      },
    },
  });
  try {
    const fallback = defaultGrouping(fixture.tables);
    assert.deepEqual(loadGrouping("groups", fixture.tables), fallback);
    stored = "corrupt";
    assert.deepEqual(loadGrouping("groups", fixture.tables), fallback);
    assert.equal(stored, "corrupt");
    stored = JSON.stringify({
      enabled: true,
      rules: [{ prefix: "", label: "Invalid" }],
    });
    assert.deepEqual(loadGrouping("groups", fixture.tables), fallback);
    stored = JSON.stringify({
      enabled: true,
      rules: [{ prefix: "content_", label: "Content", background: "#0d6efd" }],
    });
    const normalized = loadGrouping("groups", fixture.tables);
    assert.equal(normalized.rules[0]?.background, "primary");
    assert.equal(writes, 1);
    assert.deepEqual(loadGrouping("groups", fixture.tables), normalized);
    assert.equal(writes, 1);
    assert.equal(saveGrouping("groups", normalized), true);
    fail = true;
    assert.deepEqual(loadGrouping("groups", fixture.tables), fallback);
    assert.equal(saveGrouping("groups", normalized), false);
    const first = fixture.tables[0];
    assert.ok(first);
    assert.equal(displayTablePath(first, fallback), "Other tables / accounts");
  } finally {
    if (old) Object.defineProperty(globalThis, "localStorage", old);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
