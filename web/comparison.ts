import { isDatabaseUser, isDatabaseRole, roleName } from "./access.js";
import type { DatabaseGraph } from "../shared/contracts.js";
import { relationKey } from "./catalog.js";
export interface SchemaDifference {
  key: string;
  kind: string;
  name: string;
  change: "added" | "removed" | "changed";
  before: string | null;
  after: string | null;
}
function stable(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(stable).join(",") + "]";
  if (value !== null && typeof value === "object")
    return (
      "{" +
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => JSON.stringify(key) + ":" + stable(item))
        .join(",") +
      "}"
    );
  return JSON.stringify(value) ?? "null";
}
function catalog(graph: DatabaseGraph, other: DatabaseGraph) {
  const entries = new Map<string, CatalogEntry>();
  const add = (kind: string, path: string[], value: unknown) => {
    const key = JSON.stringify([kind, ...path]);
    entries.set(key, { kind, name: path.join(" / "), value: stable(value) });
  };
  const schemaName = (schema: string) =>
    graph.connection.adapter === "mysql" && schema === graph.connection.database
      ? "<database>"
      : schema;
  const tableName = (id: string | null) => {
    const table = graph.tables.find((item) => item.id === id);
    return table ? relationKey(schemaName(table.schema), table.name) : null;
  };
  addRelations(graph, other, add, schemaName, tableName);
  addObjects(graph, other, add, schemaName, tableName);
  addRoles(graph, other, add);
  addMemberships(graph, other, add);
  addGrants(graph, other, add, schemaName);
  return entries;
}
export function compareCatalogs(
  before: DatabaseGraph,
  after: DatabaseGraph,
): SchemaDifference[] {
  const left = catalog(before, after),
    right = catalog(after, before);
  const differences: SchemaDifference[] = [];
  for (const key of new Set([...left.keys(), ...right.keys()])) {
    const a = left.get(key),
      b = right.get(key);
    if (a?.value === b?.value) continue;
    const item = b ?? a;
    if (!item) continue;
    let change: SchemaDifference["change"] = "changed";
    if (!a) change = "added";
    else if (!b) change = "removed";
    differences.push({
      key,
      kind: item.kind,
      name: item.name,
      change,
      before: a?.value ?? null,
      after: b?.value ?? null,
    });
  }
  return differences.sort(
    (a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name),
  );
}

type CatalogEntry = { kind: string; name: string; value: string };
type AddCatalogEntry = (kind: string, path: string[], value: unknown) => void;
type SchemaName = (schema: string) => string;
type TableName = (id: string | null) => string | null;
function addRelations(
  graph: DatabaseGraph,
  other: DatabaseGraph,
  add: AddCatalogEntry,
  schemaName: SchemaName,
  tableName: TableName,
) {
  for (const table of graph.tables) {
    if (
      (table.kind === "view" && !other.provider.capabilities.views) ||
      (table.kind === "materialized view" &&
        !other.provider.capabilities.materializedViews)
    )
      continue;
    const path = [schemaName(table.schema), table.name];
    add("relation", path, {
      kind: table.kind,
      comment: table.comment,
      definition:
        graph.provider.capabilities.viewDefinitions &&
        other.provider.capabilities.viewDefinitions
          ? table.definition
          : null,
    });
    table.columns.forEach((column, position) =>
      add("column", [...path, column.name], { ...column, position }),
    );
    addIndexes(table, other, add, path);
    addConstraints(table, other, add, path, tableName);
  }
}
function addObjects(
  graph: DatabaseGraph,
  other: DatabaseGraph,
  add: AddCatalogEntry,
  schemaName: SchemaName,
  tableName: TableName,
) {
  for (const object of graph.objects)
    if (other.provider.capabilities.objects.includes(object.kind))
      add(object.kind, [schemaName(object.schema), object.identity], {
        kind: object.kind,
        schema: schemaName(object.schema),
        name: object.name,
        identity: object.identity,
        definition: object.definition,
        attributes: object.attributes,
        table: tableName(object.tableId),
        policy: object.policy
          ? {
              ...object.policy,
              roleIds: object.policy.roleIds
                .map((id) => (id === "PUBLIC" ? "PUBLIC" : roleName(graph, id)))
                .sort(compareNames),
            }
          : null,
      });
}
function addRoles(
  graph: DatabaseGraph,
  other: DatabaseGraph,
  add: AddCatalogEntry,
) {
  if (other.provider.capabilities.roles || other.provider.capabilities.users)
    for (const role of graph.access.roles) {
      if (
        isDatabaseUser(role)
          ? !other.provider.capabilities.users
          : !other.provider.capabilities.roles
      )
        continue;
      add("role", [role.name], {
        name: role.name,
        canLogin: role.canLogin,
        isRole: isDatabaseRole(role),
        accountLocked: role.accountLocked ?? null,
        inherit: role.inherit,
        superuser: role.superuser,
        createDatabase: role.createDatabase,
        createRole: role.createRole,
        replication: role.replication,
        bypassRowSecurity: role.bypassRowSecurity,
        connectionLimit: role.connectionLimit,
        usableRoles: role.usableRoleIds
          .map((id) => roleName(graph, id))
          .sort(compareNames),
      });
    }
}
function addMemberships(
  graph: DatabaseGraph,
  other: DatabaseGraph,
  add: AddCatalogEntry,
) {
  if (other.provider.capabilities.memberships)
    for (const membership of graph.access.memberships)
      add(
        "membership",
        [
          roleName(graph, membership.memberId),
          roleName(graph, membership.roleId),
          roleName(graph, membership.grantorId),
        ],
        { adminOption: membership.adminOption },
      );
}
function addGrants(
  graph: DatabaseGraph,
  other: DatabaseGraph,
  add: AddCatalogEntry,
  schemaName: SchemaName,
) {
  if (other.provider.capabilities.permissions)
    for (const grant of graph.access.grants) {
      const object = graph.access.objects.find(
        (item) => item.id === grant.objectId,
      );
      if (!object) continue;
      add(
        "grant",
        [
          object.kind,
          object.kind === "database"
            ? "<database>"
            : schemaName(object.schema ?? ""),
          object.kind === "database" ? "<database>" : object.name,
          roleName(graph, grant.granteeId),
          grant.privilege,
          roleName(graph, grant.grantorId),
        ],
        { grantable: grant.grantable, source: grant.source },
      );
    }
}

function addIndexes(
  table: DatabaseGraph["tables"][number],
  other: DatabaseGraph,
  add: AddCatalogEntry,
  path: string[],
) {
  if (other.provider.capabilities.indexes)
    for (const index of table.indexes)
      add("index", [...path, index.name], {
        name: index.name,
        columns: index.columns,
        method: index.method,
        predicate: index.predicate,
        unique: index.unique,
        primary: index.primary,
        definition: index.definition,
      });
}
function addConstraints(
  table: DatabaseGraph["tables"][number],
  other: DatabaseGraph,
  add: AddCatalogEntry,
  path: string[],
  tableName: TableName,
) {
  for (const constraint of table.constraints)
    if (other.provider.capabilities.constraints.includes(constraint.kind))
      add("constraint", [...path, constraint.name], {
        name: constraint.name,
        kind: constraint.kind,
        columns: constraint.columns,
        definition: constraint.definition,
        deferrable: constraint.deferrable,
        initiallyDeferred: constraint.initiallyDeferred,
        validated: constraint.validated,
        referencedTable: tableName(constraint.referencedTableId),
      });
}

function compareNames(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}
