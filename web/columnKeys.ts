import type { DatabaseGraph } from "../shared/contracts/graph.js";

/** Only referencing columns carry foreign-key constraints. */
export function foreignKeyColumns(
  graph: DatabaseGraph,
  tableId: string,
): string[] {
  return [
    ...new Set(
      graph.foreignKeys
        .filter((key) => key.source === tableId)
        .flatMap((key) => key.sourceColumns),
    ),
  ];
}
