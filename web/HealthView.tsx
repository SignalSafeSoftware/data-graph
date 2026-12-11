import { StaticTable } from "@signalsafe/data-table/StaticTable";
import { TableThemeProvider } from "@signalsafe/data-table/TableThemeProvider";
import { COMPACT_TABLE_THEME } from "./tableViewPreferences.js";
import type { DatabaseGraph } from "../shared/contracts.js";
import type { Selection } from "./selection.js";
import { healthFindings, formatBytes } from "./health.js";
export function HealthView({
  graph,
  onSelect,
}: {
  graph: DatabaseGraph;
  onSelect: (selection: Selection) => void;
}) {
  if (!graph.provider.capabilities.health)
    return <p>Health statistics are not supported by this adapter.</p>;
  const findings = healthFindings(graph);
  return (
    <TableThemeProvider theme={COMPACT_TABLE_THEME}>
      <section aria-label="Database health">
        <h3>Health and statistics</h3>
        <p className="small text-body-secondary">
          Metadata estimates only; no row scans are performed. Statistics reset:{" "}
          {graph.health.statsResetAt ?? "Unknown"}. Missing statistics mean
          unknown, not zero. No maintenance or index changes are executed.
        </p>
        <h4>Findings</h4>
        {!findings.length ? (
          <p>No findings from the available checks.</p>
        ) : (
          <ul className="list-group">
            {findings.map((finding) => (
              <li className="list-group-item" key={finding.id}>
                <button
                  className="btn btn-link btn-sm text-start"
                  onClick={() => onSelect(finding.selection)}
                >
                  {finding.title}
                </button>
                <span className="badge text-bg-secondary ms-2">
                  {finding.level}
                </span>
                <p className="small m-0">{finding.detail}</p>
              </li>
            ))}
          </ul>
        )}
        <h4 className="mt-3">Relations</h4>
        <StaticTable aria-label="Relation statistics">
          <thead>
            <tr>
              <th>Relation</th>
              <th>Estimated rows</th>
              <th>Size</th>
              <th>Last analyze</th>
            </tr>
          </thead>
          <tbody>
            {graph.health.relations.map((item) => {
              const table = graph.tables.find(
                (table) => table.id === item.tableId,
              );
              return (
                <tr key={item.tableId}>
                  <td>
                    <button
                      className="btn btn-link btn-sm"
                      onClick={() =>
                        onSelect({ kind: "table", tableId: item.tableId })
                      }
                    >
                      {table?.schema}.{table?.name}
                    </button>
                  </td>
                  <td>{item.estimatedRows?.toLocaleString() ?? "Unknown"}</td>
                  <td>{formatBytes(item.sizeBytes)}</td>
                  <td>{item.lastAnalyze ?? "Unknown"}</td>
                </tr>
              );
            })}
          </tbody>
        </StaticTable>
        <h4>Indexes</h4>
        <StaticTable aria-label="Index statistics">
          <thead>
            <tr>
              <th>Index</th>
              <th>Scans</th>
              <th>Size</th>
              <th>Valid</th>
            </tr>
          </thead>
          <tbody>
            {graph.health.indexes.map((item) => {
              const table = graph.tables.find(
                  (table) => table.id === item.tableId,
                ),
                index = table?.indexes.find(
                  (index) => index.id === item.indexId,
                );
              return (
                <tr key={item.tableId + item.indexId}>
                  <td>
                    <button
                      className="btn btn-link btn-sm"
                      onClick={() =>
                        onSelect({
                          kind: "index",
                          tableId: item.tableId,
                          objectId: item.indexId,
                        })
                      }
                    >
                      {index?.name ?? item.indexId}
                    </button>
                  </td>
                  <td>{item.scans?.toLocaleString() ?? "Unknown"}</td>
                  <td>{formatBytes(item.sizeBytes)}</td>
                  <td>
                    {item.valid === null
                      ? "Unknown"
                      : item.valid
                        ? "Yes"
                        : "No"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </StaticTable>
      </section>
    </TableThemeProvider>
  );
}
