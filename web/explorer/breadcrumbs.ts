import type { DatabaseGraph } from "../../shared/contracts/graph.js";
import type { Table } from "../../shared/contracts/catalog.js";
import type { Selection } from "../selection.js";
import { selectionKey } from "../selection.js";
import { selectionLabel } from "../catalog.js";
export function selectionBreadcrumbLabel(
  graph: DatabaseGraph,
  selection: Selection,
  table: Table | undefined,
): string | undefined {
  switch (selection.kind) {
    case "column":
      return selection.column;
    case "index":
      return (
        table?.indexes.find((item) => item.id === selection.objectId)?.name ??
        selection.kind
      );
    case "constraint":
      return (
        table?.constraints.find((item) => item.id === selection.objectId)
          ?.name ?? selection.kind
      );
    case "object":
      return selectionLabel(graph, selection);
    case "role":
      return (
        graph.access.roles.find((role) => role.id === selection.roleId)?.name ??
        "Role"
      );
    case "permission":
      return (
        graph.access.objects.find((object) => object.id === selection.objectId)
          ?.name ?? "Permissions"
      );
    case "permissions":
      return "Permissions";
    default:
      return undefined;
  }
}
export function selectionBreadcrumb(
  graph: DatabaseGraph,
  selection: Selection,
  table: Table | undefined,
) {
  const label = selectionBreadcrumbLabel(graph, selection, table);
  return label === undefined ? [] : [{ id: selectionKey(selection), label }];
}
