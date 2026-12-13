import {
  DATABASE_TABLE_DEFAULTS,
  connectionTableScope,
} from "./databaseTable.js";
import { useMemo } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { DataTable } from "@signalsafe/data-table/DataTable";
import type { TableConfig } from "@signalsafe/data-table/configuration";
import type { DatabaseGraph } from "../shared/contracts/graph.js";
import type { Table } from "../shared/contracts/catalog.js";
import { relationKey } from "./catalog.js";

export function DiagramTables({
  graph,
  queryClient,
  selected,
  onChange,
}: Readonly<{
  graph: DatabaseGraph;
  queryClient: QueryClient;
  selected: string[];
  onChange: (keys: string[]) => void;
}>) {
  const scope = useMemo(
    () => connectionTableScope(graph.connection),
    [graph.connection],
  );
  const adapter = useMemo(
    () => ({
      kind: "client" as const,
      key: "diagram-tables:" + graph.capturedAt,
      rows: graph.tables,
    }),
    [graph.tables, graph.capturedAt],
  );
  const config: TableConfig<Table> = {
    id: "diagram-tables",
    caption: `Tables (${selected.length} selected)`,
    getRowId: (table) => table.id,
    columns: [
      {
        id: "name",
        label: "Name",
        kind: "text",
        value: (table) => table.name,
        sizing: "fill",
        minWidth: 200,
        operators: ["contains", "equals"],
      },
      {
        id: "columns",
        label: "#columns",
        kind: "number",
        value: (table) => table.columns.length,
        sizing: "auto",
      },
      {
        id: "foreignKeys",
        label: "#foreign keys",
        kind: "number",
        value: (table) =>
          graph.foreignKeys.filter((key) => key.source === table.id).length,
        sizing: "auto",
      },
      {
        id: "indexes",
        label: "#indexes",
        kind: "number",
        value: (table) => table.indexes.length,
        sizing: "auto",
      },
      {
        id: "constraints",
        label: "#constraints",
        kind: "number",
        value: (table) => table.constraints.length,
        sizing: "auto",
      },
    ],
    defaultSort: [{ column: "name", direction: "asc" }],
    ...DATABASE_TABLE_DEFAULTS,
    selection: "none",
    filterMode: "popup",
  };
  const selectPage = (rows: readonly Table[], enabled: boolean) => {
    const pageKeys = new Set(
      rows.map((table) => relationKey(table.schema, table.name)),
    );
    onChange(
      enabled
        ? [...new Set([...selected, ...pageKeys])]
        : selected.filter((key) => !pageKeys.has(key)),
    );
  };
  return (
    <DataTable
      config={config}
      adapter={adapter}
      queryClient={queryClient}
      scope={scope}
      checkboxColumn={{
        headerLabel: "Select all tables on this page",
        label: (table) => `Select ${table.name}`,
        state: (table) =>
          selected.includes(relationKey(table.schema, table.name)),
        onChange: (table, enabled) => selectPage([table], enabled),
        onPageChange: selectPage,
      }}
      toolbarButtons={
        <>
          <button
            type="button"
            className="data-table-icon"
            aria-label="Select all tables"
            title="Select all tables"
            onClick={() =>
              onChange(
                graph.tables.map((table) =>
                  relationKey(table.schema, table.name),
                ),
              )
            }
          >
            <i className="bi bi-check2-all" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="data-table-icon"
            aria-label="Clear table selection"
            title="Clear table selection"
            disabled={!selected.length}
            onClick={() => onChange([])}
          >
            <i className="bi bi-x-square" aria-hidden="true" />
          </button>
        </>
      }
    />
  );
}
