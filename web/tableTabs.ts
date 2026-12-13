import type { TableFilter } from "@signalsafe/data-table/configuration";
import type { Table } from "../shared/contracts/catalog.js";
import { displayTablePath } from "./grouping.js";
import type { Grouping } from "./grouping.js";
export interface OpenTableTab {
  id: string;
  tableId: string;
  filters?: readonly TableFilter[];
}
/** Stored tab identity never depends on shortened or repeated display names. */
export function resolveTableTabs(
  opened: readonly OpenTableTab[],
  tables: readonly Table[],
  grouping: Grouping,
) {
  const byId = new Map(tables.map((table) => [table.id, table]));
  return opened.flatMap((entry) => {
    const table = byId.get(entry.tableId);
    if (!table) return [];
    const name = displayTablePath(table, grouping);
    return [
      {
        ...entry,
        table,
        tabId: "table:" + entry.id,
        label: entry.filters
          ? `${name} [${entry.filters.map((filter) => filter.value).join(", ")}]`
          : name,
      },
    ];
  });
}
