import { DATABASE_TABLE_DEFAULTS } from "./databaseTable.js";
import {
  referencedRowFilters,
  referencePreferences,
} from "./foreignKeyNavigation.js";
import { DataCellPreview } from "./DataCellPreview.js";
import {
  tableColumnLayout,
  tablePreferences,
  tableViewKey,
} from "./tableViewPreferences.js";
import { ColumnSettingsTable } from "./ColumnSettingsTable.js";
import { loadColumnSettings, saveColumnSettings } from "./columnSettings.js";
import type { ReactNode } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { DataTable } from "@signalsafe/data-table/DataTable";
import {
  DATA_MODE,
  FILTER_OPERATOR,
} from "@signalsafe/data-table/configuration";
import type {
  ServerAdapter,
  TableConfig,
  TableFilter,
  TableScope,
} from "@signalsafe/data-table/configuration";
import type { QueryClient } from "@tanstack/react-query";
import type { DatabaseGraph, Table } from "../shared/contracts.js";
import { dataRequestSchema, dataResponseSchema } from "../shared/data.js";
import { request, message } from "./api.js";
import {
  dataPage,
  dataRowsPageSchema,
  tableDataRequest,
} from "./dataTableAdapter.js";
import type { DataRow } from "./dataTableAdapter.js";
export function TableDataView({
  table,
  graph,
  onOpenTable,
  referenceFilters,
  queryClient,
  scope,
  active,
  revision,
  caption,
  toolbarButtons,
}: Readonly<{
  table: Table;
  graph: DatabaseGraph;
  onOpenTable: (tableId: string, filters: readonly TableFilter[]) => void;
  referenceFilters: readonly TableFilter[] | undefined;
  queryClient: QueryClient;
  scope: TableScope;
  active: boolean;
  revision: string;
  caption: string;
  toolbarButtons: (showData: () => void, selected: boolean) => ReactNode;
}>) {
  const names = useMemo(
    () => table.columns.slice(0, 200).map((column) => column.name),
    [table.columns],
  );
  const preferenceKey = tableViewKey(scope, "rows:" + table.id);
  const preferences = useMemo(() => {
    const store = tablePreferences(preferenceKey);
    return referenceFilters
      ? referencePreferences(scope, "rows:" + table.id, referenceFilters)
      : store;
  }, [preferenceKey, referenceFilters, scope, table.id]);
  const columnLayout = useMemo(
    () => tableColumnLayout(preferenceKey),
    [preferenceKey],
  );
  const [settings, setSettings] = useState(() =>
    loadColumnSettings(preferenceKey, names, "auto"),
  );
  const [draft, setDraft] = useState<ReturnType<
    typeof loadColumnSettings
  > | null>(null);
  const editingColumns = draft !== null;
  const [layoutRevision, setLayoutRevision] = useState(0);
  const settingsButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (layoutRevision > 0)
      settingsButton.current?.focus({ preventScroll: true });
  }, [layoutRevision]);
  const config = useMemo<TableConfig<DataRow>>(
    () => ({
      id: "rows:" + table.id,
      caption: editingColumns ? caption.replace(/ data$/, " columns") : caption,
      getRowId: (row) => row.id,
      columns: names.map((name, index) => {
        const setting = settings.find((column) => column.name === name);
        const foreignKey = graph.foreignKeys.find(
          (key) => key.source === table.id && key.sourceColumns.includes(name),
        );
        const target =
          foreignKey &&
          graph.tables.find((candidate) => candidate.id === foreignKey.target);
        return {
          id: name,
          label: setting?.alias.trim() || name,
          kind: "text" as const,
          width: setting?.width ?? 200,
          sizing: setting?.sizing ?? "auto",
          ...(setting?.sizing === "fixed" ? {} : { minWidth: 160 }),
          ...(setting?.sizing === "auto" ? { maxWidth: 480 } : {}),
          value: (row: DataRow) => row.values[index] ?? null,
          format: (value: string | number | boolean | null) => {
            if (value === null) return "NULL";
            return value === "" ? "(empty)" : String(value);
          },
          render: (row: DataRow) => {
            const filters =
              foreignKey && referencedRowFilters(foreignKey, names, row.values);
            return (
              <DataCellPreview
                value={row.values[index] ?? null}
                name={name}
                {...(target && filters
                  ? {
                      reference: {
                        tableId: target.id,
                        label: target.name,
                        open: () => onOpenTable(target.id, filters),
                      },
                    }
                  : {})}
              />
            );
          },
          operators: [
            FILTER_OPERATOR.contains,
            FILTER_OPERATOR.equals,
            FILTER_OPERATOR.notEqual,
            FILTER_OPERATOR.greaterThan,
            FILTER_OPERATOR.lessThan,
            FILTER_OPERATOR.blank,
            FILTER_OPERATOR.notBlank,
            FILTER_OPERATOR.empty,
            FILTER_OPERATOR.notEmpty,
          ],
          hidden: setting?.shown === false,
        };
      }),
      defaultSort: [],
      ...DATABASE_TABLE_DEFAULTS,
      selection: "none",
      preferences,
      persistQuery: true,
      filterMode: "popup",
      recoverEmptyPage: false,
    }),
    [
      names,
      table.id,
      graph,
      onOpenTable,
      settings,
      caption,
      preferences,
      editingColumns,
    ],
  );
  const adapter = useMemo<ServerAdapter<DataRow>>(
    () => ({
      kind: DATA_MODE.server,
      key: "database-rows:" + table.id + ":" + revision,
      read: async (query, signal) =>
        dataPage(
          await request(
            "data",
            dataResponseSchema,
            dataRequestSchema.parse(tableDataRequest(table.id, names, query)),
            signal,
          ),
        ),
      decode: (value) => dataRowsPageSchema.parse(value),
    }),
    [table.id, names, revision],
  );
  if (!names.length) return <p>No columns available.</p>;
  return (
    <DataTable
      key={layoutRevision}
      columnLayout={columnLayout}
      config={config}
      adapter={adapter}
      scope={scope}
      queryClient={queryClient}
      active={active}
      describeError={message}
      bodyContent={
        draft ? (
          <ColumnSettingsTable columns={draft} onChange={setDraft} />
        ) : undefined
      }
      toolbarButtons={
        <>
          {toolbarButtons(() => setDraft(null), !editingColumns)}
          <button
            type="button"
            className="data-table-icon"
            title="Column settings"
            aria-label="Column settings"
            aria-pressed={draft !== null}
            ref={settingsButton}
            onClick={() =>
              setDraft(
                draft ? null : loadColumnSettings(preferenceKey, names, "auto"),
              )
            }
          >
            <i className="bi bi-layout-three-columns" aria-hidden="true" />
          </button>
          {draft && (
            <>
              <button
                type="button"
                className="data-table-icon"
                title="Cancel column settings"
                aria-label="Cancel column settings"
                onClick={() => setDraft(null)}
              >
                <i className="bi bi-x-lg" aria-hidden="true" />
              </button>
              <button
                type="button"
                className="data-table-icon"
                title="Apply column settings"
                aria-label="Apply column settings"
                onClick={() => {
                  saveColumnSettings(preferenceKey, draft);
                  setSettings(draft);
                  setDraft(null);
                  setLayoutRevision((revision) => revision + 1);
                }}
              >
                <i className="bi bi-check-lg" aria-hidden="true" />
              </button>
            </>
          )}
        </>
      }
    />
  );
}
