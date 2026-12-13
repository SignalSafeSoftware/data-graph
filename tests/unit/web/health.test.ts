import assert from "node:assert/strict";
import { test } from "node:test";
import { formatBytes, healthFindings } from "../../../web/health.js";
import { fixture, table } from "../../support/fixtures.js";

test("health findings distinguish failed builds, unused indexes and unvalidated constraints", () => {
  const index = (id: string, primary = false) => ({
    id,
    name: id,
    definition: "CREATE INDEX",
    unique: primary,
    primary,
    method: "btree",
    columns: ["id"],
    predicate: null,
  });
  const graph = {
    ...fixture,
    tables: [
      {
        ...table("1", "accounts"),
        indexes: [
          index("invalid"),
          index("unused"),
          index("primary", true),
          index("unknown"),
          index("used"),
        ],
        constraints: [true, false].map((validated) => ({
          id: String(validated),
          name: "positive",
          kind: "check" as const,
          columns: ["id"],
          definition: "CHECK (id > 0)",
          deferrable: false,
          initiallyDeferred: false,
          validated,
          referencedTableId: null,
        })),
      },
    ],
    health: {
      ...fixture.health,
      indexes: [
        { indexId: "invalid", valid: false, scans: 0 },
        { indexId: "unused", valid: true, scans: 0 },
        { indexId: "primary", valid: true, scans: 0 },
        { indexId: "used", valid: true, scans: 10 },
        { indexId: "unknown", valid: null, scans: null },
      ].map((stats) => ({ ...stats, tableId: "1", sizeBytes: null })),
    },
  };
  const findings = healthFindings(graph);
  assert.deepEqual(
    findings.map(({ id, level, selection }) => ({ id, level, selection })),
    [
      {
        id: "constraint:false",
        level: "warning",
        selection: { kind: "constraint", tableId: "1", objectId: "false" },
      },
      {
        id: "invalid:invalid",
        level: "warning",
        selection: { kind: "index", tableId: "1", objectId: "invalid" },
      },
      {
        id: "unused:unused",
        level: "info",
        selection: { kind: "index", tableId: "1", objectId: "unused" },
      },
    ],
  );
  assert.match(findings[0]?.detail ?? "", /public.accounts: positive/);
  assert.match(findings[1]?.detail ?? "", /Investigate the index build/);
  assert.match(
    findings[2]?.detail ?? "",
    /does not establish that the index is unnecessary/,
  );
  assert.deepEqual(
    healthFindings({ ...graph, health: fixture.health }).map((item) => item.id),
    ["constraint:false"],
  );
});

test("byte sizes retain unknown values and scale through the largest supported unit", () => {
  const cases: [number | null, string][] = [
    [null, "Unknown"],
    [0, "0 B"],
    [1023, "1023 B"],
    [1024, "1.0 KiB"],
    [1536, "1.5 KiB"],
    [1024 ** 2, "1.0 MiB"],
    [1024 ** 3, "1.0 GiB"],
    [1024 ** 4, "1.0 TiB"],
    [1024 ** 5, "1024.0 TiB"],
  ];
  for (const [value, expected] of cases)
    assert.equal(formatBytes(value), expected);
});
