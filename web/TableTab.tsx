import {
  DATABASE_TABLE_DEFAULTS,
  connectionTableScope,
} from "./databaseTable.js";
import {
  tableColumnLayout,
  tablePreferences,
  tableViewKey,
} from "./tableViewPreferences.js";
import { useMemo, useState } from "react";
import { DataTable } from "@signalsafe/data-table/DataTable";
import { DATA_MODE } from "@signalsafe/data-table/configuration";
import type {
  TableConfig,
  TableFilter,
  TableScope,
} from "@signalsafe/data-table/configuration";
import type { QueryClient } from "@tanstack/react-query";
import type { DatabaseGraph } from "../shared/contracts/graph.js";
import type { Table } from "../shared/contracts/catalog.js";
import type { Selection } from "./selection.js";
import type { Grouping } from "./grouping.js";
import { displayTablePath } from "./grouping.js";
import { TableDataView } from "./DataView.js";
import { schemaTableColumns } from "./schemaTableColumns.js";
type Column = Table["columns"][number];
export function TableTab({
  table,
  graph,
  grouping,
  queryClient,
  active,
  onSelect,
  onOpenTable,
  referenceFilters,
}: Readonly<{
  table: Table;
  graph: DatabaseGraph;
  grouping: Grouping;
  queryClient: QueryClient;
  active: boolean;
  onSelect: (selection: Selection) => void;
  onOpenTable: (tableId: string, filters: readonly TableFilter[]) => void;
  referenceFilters: readonly TableFilter[] | undefined;
}>) {
  const [view, setView] = useState<"schema" | "data">("data");
  const scope = useMemo<TableScope>(
    () => connectionTableScope(graph.connection),
    [graph.connection],
  );
  const preferences = useMemo(
    () => tablePreferences(tableViewKey(scope, "schema:" + table.id)),
    [scope, table.id],
  );
  const columnLayout = useMemo(
    () => tableColumnLayout(tableViewKey(scope, "schema:" + table.id)),
    [scope, table.id],
  );
  const config = useMemo<TableConfig<Column>>(
    () => ({
      id: "schema:" + table.id,
      caption:
        displayTablePath(table, grouping).replaceAll(" / ", "/") + " schema",
      getRowId: (column) => column.name,
      columns: schemaTableColumns(table, graph),
      stableSortColumn: "ordinal",
      showClearFilters: false,
      defaultSort: [],
      ...DATABASE_TABLE_DEFAULTS,
      selection: "none",
      preferences,
      persistQuery: true,
      filterMode: "popup",
    }),
    [graph, table, grouping, preferences],
  );
  const adapter = useMemo(
    () => ({
      kind: DATA_MODE.client,
      key: "schema:" + table.id + ":" + graph.capturedAt,
      rows: table.columns,
    }),
    [table, graph.capturedAt],
  );
  const viewButtons = (
    showData = () => setView("data"),
    dataSelected = view === "data",
    showSchema = () => setView("schema"),
  ) => (
    <>
      <button
        className="data-table-icon"
        type="button"
        title="Schema"
        aria-label="Show schema"
        aria-pressed={view === "schema"}
        onClick={showSchema}
      >
        <i className="bi bi-diagram-3" aria-hidden="true" />
      </button>
      <button
        className="data-table-icon"
        type="button"
        title="Data"
        aria-label="Show data"
        aria-pressed={dataSelected}
        onClick={showData}
      >
        <i className="bi bi-table" aria-hidden="true" />
      </button>
    </>
  );
  return (
    <section
      className="table-tab"
      aria-label={`${table.schema}.${table.name} table workspace`}
    >
      <div className="schema-table-view" hidden={view !== "schema"}>
        <DataTable
          columnLayout={columnLayout}
          toolbarButtons={viewButtons()}
          config={config}
          adapter={adapter}
          queryClient={queryClient}
          scope={scope}
          active={active && view === "schema"}
          activateOn="click"
          onActivate={(column) =>
            onSelect({ kind: "column", tableId: table.id, column: column.name })
          }
        />
      </div>
      <div className="data-table-view" hidden={view !== "data"}>
        <TableDataView
          table={table}
          graph={graph}
          onOpenTable={onOpenTable}
          referenceFilters={referenceFilters}
          queryClient={queryClient}
          scope={scope}
          active={active && view === "data"}
          revision={graph.capturedAt}
          caption={
            displayTablePath(table, grouping).replaceAll(" / ", "/") + " data"
          }
          toolbarButtons={(showData, selected) =>
            viewButtons(
              () => {
                setView("data");
                showData();
              },
              selected,
              () => {
                showData();
                setView("schema");
              },
            )
          }
        />
      </div>
    </section>
  );
}
