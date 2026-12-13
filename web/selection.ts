import { isDatabaseUser, isDatabaseRole } from "./access.js";
import { z } from "zod";
import type { DatabaseGraph } from "../shared/contracts/graph.js";
export const selectionSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("database") }),
  z.strictObject({ kind: z.literal("permissions") }),
  z.strictObject({ kind: z.literal("role"), roleId: z.string() }),
  z.strictObject({ kind: z.literal("permission"), objectId: z.string() }),
  z.strictObject({ kind: z.literal("object"), objectId: z.string() }),
  z.strictObject({ kind: z.literal("table"), tableId: z.string() }),
  z.strictObject({
    kind: z.literal("column"),
    tableId: z.string(),
    column: z.string(),
  }),
  z.strictObject({
    kind: z.literal("index"),
    tableId: z.string(),
    objectId: z.string(),
  }),
  z.strictObject({
    kind: z.literal("constraint"),
    tableId: z.string(),
    objectId: z.string(),
  }),
]);
export type Selection = z.infer<typeof selectionSchema>;
export function selectionKey(selection: Selection): string {
  if (selection.kind === "database" || selection.kind === "permissions")
    return selection.kind;
  if (selection.kind === "role") return "role:" + selection.roleId;
  if (selection.kind === "permission" || selection.kind === "object")
    return selection.kind + ":" + selection.objectId;
  if (selection.kind === "index" || selection.kind === "constraint")
    return `${selection.kind}:${selection.tableId}:${encodeURIComponent(selection.objectId)}`;
  return selection.kind === "table"
    ? "table:" + selection.tableId
    : "column:" +
        selection.tableId +
        ":" +
        encodeURIComponent(selection.column);
}
export function resolveSelection(
  graph: DatabaseGraph,
  selection: Selection,
): Selection {
  if ("tableId" in selection) return resolveTableSelection(graph, selection);
  return resolveGlobalSelection(graph, selection);
}

type TableSelection = Extract<Selection, { tableId: string }>;
function resolveGlobalSelection(
  graph: DatabaseGraph,
  selection: Exclude<Selection, TableSelection>,
): Selection {
  if (selection.kind === "database") return selection;
  if (selection.kind === "object")
    return graph.objects.some(
      (object) =>
        object.id === selection.objectId &&
        graph.provider.capabilities.objects.includes(object.kind),
    )
      ? selection
      : { kind: "database" };
  if (selection.kind === "role") return resolveRoleSelection(graph, selection);
  if (selection.kind === "permissions")
    return graph.provider.capabilities.permissions
      ? selection
      : { kind: "database" };
  return graph.provider.capabilities.permissions &&
    graph.access.objects.some((item) => item.id === selection.objectId)
    ? selection
    : { kind: "database" };
}
function resolveTableSelection(
  graph: DatabaseGraph,
  selection: TableSelection,
): Selection {
  const table = graph.tables.find((t) => t.id === selection.tableId);
  if (!table) return { kind: "database" };
  if (
    selection.kind === "column" &&
    !table.columns.some((c) => c.name === selection.column)
  )
    return { kind: "table", tableId: table.id };
  if (
    selection.kind === "index" &&
    (!graph.provider.capabilities.indexes ||
      !table.indexes.some((index) => index.id === selection.objectId))
  )
    return { kind: "table", tableId: table.id };
  if (
    selection.kind === "constraint" &&
    !table.constraints.some(
      (constraint) =>
        constraint.id === selection.objectId &&
        graph.provider.capabilities.constraints.includes(constraint.kind),
    )
  )
    return { kind: "table", tableId: table.id };
  return selection;
}

function resolveRoleSelection(
  graph: DatabaseGraph,
  selection: Extract<Selection, { kind: "role" }>,
): Selection {
  const role = graph.access.roles.find((item) => item.id === selection.roleId);
  return role &&
    ((isDatabaseUser(role) && graph.provider.capabilities.users) ||
      (isDatabaseRole(role) && graph.provider.capabilities.roles))
    ? selection
    : { kind: "database" };
}

/** Keep a column or constraint inspector when its owning canvas table is reselected. */
export function selectCanvasTable(
  previous: Selection,
  tableId: string,
): Selection {
  return "tableId" in previous && previous.tableId === tableId
    ? previous
    : { kind: "table", tableId };
}
