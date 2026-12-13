import {
  DATABASE_TABLE_DEFAULTS,
  connectionTableScope,
} from "./databaseTable.js";
import { useMemo } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { DataTable } from "@signalsafe/data-table/DataTable";
import type { TableConfig } from "@signalsafe/data-table/configuration";
import type {
  Connection,
  DatabaseChoice,
} from "../shared/contracts/connection.js";
interface Props {
  connection: Connection;
  queryClient: QueryClient;
  databases: DatabaseChoice[];
  showCurrentDatabase: boolean;
  active: boolean;
  loading: boolean;
  onSelect: (database: string) => Promise<void>;
  onRefresh: () => void;
  onClose: () => void;
}
export function DatabaseSelectionTable(props: Readonly<Props>) {
  const { connection, databases, active } = props;
  const scope = useMemo(
    () => connectionTableScope(connection, "server"),
    [connection],
  );
  const config: TableConfig<DatabaseChoice> = {
    id: "database-picker",
    caption: "Available databases",
    getRowId: (row) => row.name,
    columns: [
      {
        id: "name",
        label: "Database",
        kind: "text",
        sizing: "fill",
        minWidth: 180,
        value: (row) => row.name,
        render: (row) =>
          row.available ? (
            <a
              className="database-name-link"
              href={`#database/${encodeURIComponent(row.name)}`}
              aria-disabled={!active}
              tabIndex={active ? 0 : -1}
              onClick={(event) => {
                event.preventDefault();
                if (active) void props.onSelect(row.name);
              }}
            >
              {row.name}
            </a>
          ) : (
            row.name
          ),
        operators: ["contains", "equals"],
      },
      {
        id: "tables",
        label: "Tables",
        kind: "number",
        sizing: "auto",
        value: (row) => row.tables,
        format: (value) => (value === null ? "—" : String(value)),
        operators: ["equals", "greaterThan", "lessThan"],
      },
      {
        id: "schemas",
        label: "Schemas",
        kind: "number",
        sizing: "auto",
        value: (row) => row.schemas,
        format: (value) => (value === null ? "—" : String(value)),
        operators: ["equals", "greaterThan", "lessThan"],
      },
      {
        id: "status",
        label: "Status",
        kind: "text",
        sizing: "auto",
        value: (row) => {
          if (row.current && props.showCurrentDatabase) return "Current";
          return row.available ? "Available" : "Unavailable";
        },
        operators: ["equals"],
      },
    ],
    defaultSort: [{ column: "name", direction: "asc" }],
    ...DATABASE_TABLE_DEFAULTS,
    selection: "none",
    filterMode: "popup",
    messages: { empty: "No accessible databases found." },
  };
  const adapter = useMemo(
    () => ({
      kind: "client" as const,
      key: "database-picker",
      rows: databases,
    }),
    [databases],
  );
  return (
    <section className="database-selection" aria-label="Available databases">
      <DataTable
        config={config}
        adapter={adapter}
        scope={scope}
        queryClient={props.queryClient}
        active={active}
        onRefresh={props.onRefresh}
        bodyContent={
          props.loading ? (
            <output className="d-block mb-3">
              Loading databases and table counts…
            </output>
          ) : undefined
        }
        toolbarButtons={
          <button
            type="button"
            className="data-table-icon"
            aria-label="Close database picker"
            title="Close database picker"
            disabled={!active}
            onClick={props.onClose}
          >
            <i className="bi bi-x-lg" aria-hidden="true" />
          </button>
        }
      />
    </section>
  );
}
