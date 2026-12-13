import { databaseRoleSchema } from "../../shared/contracts/access.js";
import { graphSchema } from "../../shared/contracts/graph.js";
import type { WorkspaceState } from "../../web/workspaces.js";
import { fixture } from "./fixtures.js";
export function richGraph() {
  const role = (id: string, canLogin: boolean) =>
    databaseRoleSchema.parse({
      id,
      name: id,
      canLogin,
      inherit: true,
      superuser: false,
      createDatabase: false,
      createRole: false,
      replication: false,
      bypassRowSecurity: false,
      connectionLimit: -1,
      usableRoleIds: canLogin ? [id, "readers"] : [id],
    });
  const graph = structuredClone(fixture);
  const first = graph.tables[0];
  if (!first) throw new Error("Fixture requires accounts");
  first.indexes.push({
    id: "idx",
    name: "account_idx",
    method: "btree",
    columns: ["id"],
    predicate: null,
    definition: "CREATE INDEX account_idx ON accounts(id)",
    unique: true,
    primary: false,
  });
  first.constraints.push({
    id: "check",
    name: "id_positive",
    kind: "check",
    columns: ["id"],
    definition: "CHECK (id > 0)",
    deferrable: false,
    initiallyDeferred: false,
    validated: false,
    referencedTableId: null,
  });
  graph.access = {
    roles: [
      role("reader", true),
      role("readers", false),
      { ...role("admin", true), superuser: true, bypassRowSecurity: true },
    ],
    memberships: [
      {
        memberId: "reader",
        roleId: "readers",
        grantorId: "admin",
        inheritOption: true,
        adminOption: true,
      },
    ],
    objects: [
      {
        id: "object",
        kind: "table",
        name: "accounts",
        schema: "public",
        tableId: "1",
        column: null,
        ownerRoleId: "admin",
        rowSecurityEnabled: true,
        rowSecurityForced: false,
      },
    ],
    grants: [
      {
        id: "grant",
        objectId: "object",
        granteeId: "readers",
        grantorId: "admin",
        privilege: "SELECT",
        grantable: true,
        source: "explicit",
      },
    ],
    effectiveRoleId: "reader",
    effectivePrivileges: [{ objectId: "object", privileges: ["SELECT"] }],
    notes: ["Visible roles only"],
  };
  graph.objects = [
    {
      id: "policy",
      kind: "policy",
      schema: "public",
      name: "reader_policy",
      identity: "accounts.reader_policy",
      tableId: "1",
      definition: "USING (true)",
      attributes: [{ name: "command", value: "SELECT" }],
      policy: {
        roleIds: ["readers"],
        command: "SELECT",
        permissive: true,
        using: "true",
        check: null,
      },
    },
  ];
  graph.dependencies = [
    {
      id: "dep",
      source: "relation:2",
      target: "relation:1",
      kind: "foreign key",
      name: "orders_owner_fkey",
    },
    {
      id: "policydep",
      source: "policy",
      target: "relation:1",
      kind: "policy",
      name: "reader_policy",
    },
  ];
  graph.health = {
    statsResetAt: graph.capturedAt,
    relations: [
      {
        tableId: "1",
        sizeBytes: 1024,
        estimatedRows: 3,
        lastAnalyze: graph.capturedAt,
      },
      {
        tableId: "missing",
        sizeBytes: null,
        estimatedRows: null,
        lastAnalyze: null,
      },
    ],
    indexes: [
      { tableId: "1", indexId: "idx", sizeBytes: 1024, scans: 0, valid: false },
      {
        tableId: "1",
        indexId: "unknown",
        sizeBytes: null,
        scans: null,
        valid: null,
      },
      {
        tableId: "missing",
        indexId: "gone",
        sizeBytes: 0,
        scans: 1,
        valid: true,
      },
    ],
  };
  return graphSchema.parse(graph);
}

export function workspaceState(): WorkspaceState {
  return {
    grouping: { enabled: false, rules: [] },
    hiddenGroups: [],
    schema: "",
    showAuxiliary: false,
    neighbors: false,
    grid: true,
    minimap: false,
    groupOrientation: "grid",
    selection: { kind: "database" },
    positions: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    focusKeys: [],
    focusNeighbors: false,
    tree: {
      query: "",
      closedSections: [],
      expanded: [],
      searchCollapsed: [],
      type: "all",
    },
  };
}
