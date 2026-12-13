import type { DatabaseGraph } from "../shared/contracts/graph.js";
import type { CatalogObject } from "../shared/contracts/catalog.js";
import type { Selection } from "./selection.js";
export const OBJECT_LABELS: Record<CatalogObject["kind"], string> = {
  sequence: "Sequences",
  enum: "Enums",
  domain: "Domains",
  function: "Functions",
  procedure: "Procedures",
  trigger: "Triggers",
  partition: "Partitions",
  policy: "Row-security policies",
};
export function relationKey(schema: string, name: string) {
  return JSON.stringify([schema, name]);
}
export function entitySelection(graph: DatabaseGraph, id: string): Selection {
  if (id.startsWith("relation:")) {
    const tableId = id.slice(9);
    if (graph.tables.some((table) => table.id === tableId))
      return { kind: "table", tableId };
  }
  if (graph.objects.some((object) => object.id === id))
    return { kind: "object", objectId: id };
  return { kind: "database" };
}
export function entityLabel(graph: DatabaseGraph, id: string) {
  if (id.startsWith("relation:")) {
    const table = graph.tables.find((item) => item.id === id.slice(9));
    if (table) return `${table.schema}.${table.name}`;
  }
  const object = graph.objects.find((item) => item.id === id);
  return object ? `${object.schema}.${object.identity}` : id;
}
export function selectedEntity(selection: Selection): string | null {
  if ("tableId" in selection) return "relation:" + selection.tableId;
  return selection.kind === "object" ? selection.objectId : null;
}
export function selectionLabel(
  graph: DatabaseGraph,
  selection: Selection,
): string {
  if (selection.kind === "role")
    return (
      graph.access.roles.find((role) => role.id === selection.roleId)?.name ??
      "Missing role"
    );
  if (selection.kind === "permission")
    return (
      graph.access.objects.find((object) => object.id === selection.objectId)
        ?.name ?? "Missing permissions"
    );
  if (selection.kind === "object")
    return entityLabel(graph, selection.objectId);
  if (selection.kind === "column")
    return (
      entityLabel(graph, "relation:" + selection.tableId) +
      "." +
      selection.column
    );
  if (selection.kind === "index" || selection.kind === "constraint") {
    const table = graph.tables.find((item) => item.id === selection.tableId);
    return (
      (selection.kind === "index" ? table?.indexes : table?.constraints)?.find(
        (item) => item.id === selection.objectId,
      )?.name ?? "Missing object"
    );
  }
  if (selection.kind === "table")
    return entityLabel(graph, "relation:" + selection.tableId);
  return selection.kind === "permissions"
    ? "Permissions"
    : graph.connection.database;
}
export function dependenciesFor(
  graph: DatabaseGraph,
  id: string,
  direction: "references" | "dependents",
  depth = 1,
) {
  const found = new Map<string, { id: string; via: string; depth: number }>();
  const visited = new Set([id]);
  let frontier = [id];
  for (let level = 1; level <= Math.min(8, Math.max(1, depth)); level++) {
    const next: string[] = [];
    for (const current of frontier)
      for (const other of dependencyNeighbors(graph, current, direction)) {
        if (visited.has(other)) continue;
        visited.add(other);
        found.set(other, { id: other, via: current, depth: level });
        next.push(other);
      }
    frontier = next;
  }
  return [...found.values()].sort(
    (a, b) =>
      a.depth - b.depth ||
      entityLabel(graph, a.id).localeCompare(entityLabel(graph, b.id)),
  );
}
export function focusTableIds(
  graph: DatabaseGraph,
  keys: string[],
  neighbors: boolean,
): Set<string> {
  const wanted = new Set(keys);
  const ids = new Set(
    graph.tables
      .filter((table) => wanted.has(relationKey(table.schema, table.name)))
      .map((table) => table.id),
  );
  if (neighbors) {
    const original = new Set(ids);
    for (const edge of graph.foreignKeys)
      if (original.has(edge.source) || original.has(edge.target)) {
        ids.add(edge.source);
        ids.add(edge.target);
      }
  }
  return ids;
}

function dependencyNeighbors(
  graph: DatabaseGraph,
  current: string,
  direction: "references" | "dependents",
): string[] {
  return graph.dependencies.flatMap((edge) => {
    const matches =
      direction === "references"
        ? edge.source === current
        : edge.target === current;
    if (!matches) return [];
    return [direction === "references" ? edge.target : edge.source];
  });
}
