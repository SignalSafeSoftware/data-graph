import { useState } from "react";
import { graphSchema } from "../shared/contracts/graph.js";
import type { DatabaseGraph } from "../shared/contracts/graph.js";
import type { Library } from "./workspaces.js";
import { request, message } from "./api.js";
import { compareCatalogs } from "./comparison.js";
import type { SchemaDifference } from "./comparison.js";
import { downloadFile } from "./exports/download.js";
export function ComparisonView({
  graph,
  library,
  update,
}: Readonly<{
  graph: DatabaseGraph;
  library: Library;
  update: (change: (library: Library) => Library) => boolean;
}>) {
  const [name, setName] = useState(""),
    [baseline, setBaseline] = useState(""),
    [database, setDatabase] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [result, setResult] = useState<SchemaDifference[] | null>(null),
    [baselineName, setBaselineName] = useState(""),
    [filter, setFilter] = useState("all");
  async function compare() {
    setBusy(true);
    setError("");
    try {
      const saved = library.snapshots.find((item) => item.id === baseline);
      const source =
        saved?.graph ?? (await request("compare", graphSchema, { database }));
      setResult(compareCatalogs(source, graph));
      setBaselineName(saved?.name ?? source.connection.database);
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy(false);
    }
  }
  async function importSnapshot(file: File | undefined) {
    if (!file) return;
    try {
      if (file.size > 8_000_000) throw new Error("Snapshot exceeds 8 MB.");
      const imported = graphSchema.parse(JSON.parse(await file.text()));
      if (
        update((current) => ({
          ...current,
          snapshots: [
            ...current.snapshots,
            {
              id: crypto.randomUUID(),
              name: file.name.slice(0, 100) || "Imported snapshot",
              graph: imported,
            },
          ],
        }))
      )
        setError("");
    } catch {
      setError(
        "That file is not a valid current schema snapshot, or exceeds the import size limit.",
      );
    }
  }
  return (
    <section aria-label="Schema comparison">
      <h3>Snapshots and schema comparison</h3>
      <p className="small text-body-secondary">
        Snapshots contain the current visible catalog, including object
        definitions and permissions. They contain no table rows or connection
        passwords. Comparisons use names, not engine object IDs, and compare
        supported object families shared by both adapters.
      </p>
      <div className="tool-form">
        <label>
          <span>Snapshot name</span>
          <input
            className="form-control form-control-sm"
            value={name}
            maxLength={100}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <button
          className="btn btn-outline-secondary btn-sm"
          disabled={!name.trim()}
          onClick={() => {
            if (
              update((current) => ({
                ...current,
                snapshots: [
                  ...current.snapshots,
                  { id: crypto.randomUUID(), name: name.trim(), graph },
                ],
              }))
            )
              setName("");
          }}
        >
          Save snapshot
        </button>
        <button
          className="btn btn-outline-secondary btn-sm"
          onClick={() =>
            downloadFile(
              "database-schema.json",
              JSON.stringify(graph, null, 2),
              "application/json",
            )
          }
        >
          Download snapshot
        </button>
        <label>
          <span>Import snapshot</span>
          <input
            className="form-control form-control-sm"
            type="file"
            accept=".json,application/json"
            onChange={(event) => {
              void importSnapshot(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </label>
      </div>
      <div className="tool-form mt-3">
        <label>
          <span>Baseline</span>
          <select
            className="form-select form-select-sm"
            value={baseline}
            onChange={(event) => setBaseline(event.target.value)}
          >
            <option value="">Another database on this server</option>
            {library.snapshots.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} · {item.graph.connection.database}
              </option>
            ))}
          </select>
        </label>
        {!baseline && (
          <label>
            <span>Baseline database</span>
            <input
              className="form-control form-control-sm"
              value={database}
              maxLength={128}
              onChange={(event) => setDatabase(event.target.value)}
            />
          </label>
        )}
        <button
          className="btn btn-primary btn-sm"
          disabled={busy || (!baseline && !database)}
          onClick={() => void compare()}
        >
          {busy ? "Comparing…" : "Compare with current catalog"}
        </button>
      </div>
      {error && (
        <p className="alert alert-danger" role="alert">
          {error}
        </p>
      )}
      {result && (
        <>
          <output className="d-block mb-3">
            {baselineName} → {graph.connection.database}: {result.length}{" "}
            differences.
          </output>
          <label>
            <span>Change type</span>
            <select
              className="form-select form-select-sm"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            >
              {["all", "added", "removed", "changed"].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <button
            className="btn btn-outline-secondary btn-sm my-2"
            onClick={() =>
              downloadFile(
                "schema-comparison.json",
                JSON.stringify(
                  {
                    baseline: baselineName,
                    current: graph.connection.database,
                    differences: result,
                  },
                  null,
                  2,
                ),
                "application/json",
              )
            }
          >
            Export comparison
          </button>
          <ul className="list-group">
            {result
              .filter((item) => filter === "all" || item.change === filter)
              .map((item) => (
                <li className="list-group-item" key={item.key}>
                  <strong>
                    {item.change} · {item.kind} · {item.name}
                  </strong>
                  <details>
                    <summary>Before / after</summary>
                    <pre className="tool-source">{item.before ?? "Absent"}</pre>
                    <pre className="tool-source">{item.after ?? "Absent"}</pre>
                  </details>
                </li>
              ))}
          </ul>
        </>
      )}
      {library.snapshots.length > 0 && (
        <details className="mt-3">
          <summary>Manage snapshots</summary>
          {library.snapshots.map((item) => (
            <div className="tool-list-row" key={item.id}>
              <span>{item.name}</span>
              <button
                className="btn btn-link btn-sm"
                onClick={() =>
                  downloadFile(
                    "database-schema.json",
                    JSON.stringify(item.graph, null, 2),
                    "application/json",
                  )
                }
              >
                Download
              </button>
              <button
                className="btn btn-link btn-sm"
                onClick={() =>
                  update((current) => ({
                    ...current,
                    snapshots: current.snapshots.filter(
                      (snapshot) => snapshot.id !== item.id,
                    ),
                  }))
                }
              >
                Remove
              </button>
            </div>
          ))}
        </details>
      )}
    </section>
  );
}
