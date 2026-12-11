import {
  DATABASE_TABLE_DEFAULTS,
  connectionTableScope,
} from "./databaseTable.js";
import { useEffect, useMemo, useRef, useState } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { DataTable } from "@signalsafe/data-table/DataTable";
import type { TableConfig } from "@signalsafe/data-table/configuration";
import type { Connection } from "../shared/contracts.js";
import { sqlRequestSchema, sqlResultSchema } from "../shared/sql.js";
import type { SqlResult } from "../shared/sql.js";
import { request, message } from "./api.js";
interface ResultRow {
  id: string;
  values: (string | null)[];
}
export function SqlView({
  connection,
  queryClient,
  active,
}: {
  connection: Connection;
  queryClient: QueryClient;
  active: boolean;
}) {
  const [sql, setSql] = useState("SELECT 1 AS example;");
  const [result, setResult] = useState<SqlResult | null>(null);
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);
  const [revision, setRevision] = useState(0);
  const busy = useRef(false);
  const editorInput = useRef<HTMLTextAreaElement>(null);
  const runButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef<"editor" | "run" | null>(null);
  useEffect(() => {
    if (running || !restoreFocus.current) return;
    (restoreFocus.current === "editor"
      ? editorInput.current
      : runButton.current
    )?.focus();
    restoreFocus.current = null;
  }, [running]);
  const rows = useMemo(
    () =>
      result?.rows.map((values, index) => ({ id: String(index), values })) ??
      [],
    [result],
  );
  const scope = useMemo(() => connectionTableScope(connection), [connection]);
  const config: TableConfig<ResultRow> = {
    id: "sql-results",
    caption: "SQL query",
    getRowId: (row) => row.id,
    columns:
      result?.columns.map((label, index) => ({
        id: String(index),
        label,
        kind: "text",
        sizing: "auto",
        minWidth: 160,
        maxWidth: 480,
        value: (row) => row.values[index] ?? null,
        format: (value) => (value === null ? "NULL" : String(value)),
        sortable: !result?.hasMore,
        operators: result?.hasMore ? [] : ["contains", "equals"],
      })) ?? [],
    defaultSort: [],
    ...DATABASE_TABLE_DEFAULTS,
    selection: "none",
    filterMode: "popup",
  };
  async function run() {
    if (busy.current) return;
    const input = sqlRequestSchema.safeParse({ sql });
    if (!input.success || !sql.trim()) {
      setError("Enter a query of up to 20,000 characters.");
      return;
    }
    restoreFocus.current =
      document.activeElement === editorInput.current ? "editor" : "run";
    busy.current = true;
    setRunning(true);
    setError("");
    setResult(null);
    try {
      setResult(await request("sql", sqlResultSchema, input.data));
      setRevision((value) => value + 1);
    } catch (failure) {
      setError(message(failure));
    } finally {
      busy.current = false;
      setRunning(false);
    }
  }
  return (
    <section className="sql-workspace" aria-label="SQL query workspace">
      <DataTable
        key={revision}
        config={config}
        adapter={{ kind: "client", key: "sql:" + revision, rows }}
        scope={scope}
        queryClient={queryClient}
        active={active && !running}
        onRefresh={run}
        toolbarButtons={
          <button
            type="button"
            className="data-table-icon"
            ref={runButton}
            aria-label="Run query"
            title="Run query (Ctrl/⌘+Enter)"
            disabled={!active || running || !sql.trim()}
            onClick={() => void run()}
          >
            <i
              className={running ? "bi bi-hourglass-split" : "bi bi-play-fill"}
              aria-hidden="true"
            />
          </button>
        }
        beforeContent={
          <div className="sql-editor-content">
            <label className="visually-hidden" htmlFor="database-sql">
              SQL query
            </label>
            <textarea
              ref={editorInput}
              id="database-sql"
              className="form-control form-control-sm font-monospace"
              rows={4}
              value={sql}
              spellCheck={false}
              maxLength={20000}
              aria-describedby="database-sql-help"
              onChange={(event) => setSql(event.target.value)}
              onKeyDown={(event) => {
                if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                  event.preventDefault();
                  void run();
                }
              }}
            />
            <span id="database-sql-help" className="visually-hidden">
              Read-only SELECT / WITH queries. Ctrl/⌘+Enter runs the query.
              First 100 rows; 10 second limit.
            </span>
            <p role="status" className="small text-body-secondary mb-0">
              {running
                ? "Executing query…"
                : result
                  ? `${result.rows.length} ${result.rows.length === 1 ? "row" : "rows"} returned in ${Math.round(result.durationMs)} ms.${result.hasMore ? " More rows exist; refine the SQL to filter or sort the full result." : ""}${result.truncated ? " Long cell values were shortened." : ""}`
                  : "Run a query to see its results."}
            </p>
          </div>
        }
        bodyContent={
          result ? undefined : (
            <div
              className="sql-result-status"
              role={error ? "alert" : "status"}
            >
              {error || (running ? "Executing query…" : "No items.")}
            </div>
          )
        }
      />
    </section>
  );
}
