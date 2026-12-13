import type { DatabaseGraph } from "../shared/contracts/graph.js";
import type { Selection } from "./selection.js";
export interface HealthFinding {
  id: string;
  level: "info" | "warning";
  title: string;
  detail: string;
  selection: Selection;
}
export function healthFindings(graph: DatabaseGraph): HealthFinding[] {
  const findings: HealthFinding[] = [];
  for (const table of graph.tables) {
    for (const constraint of table.constraints)
      if (!constraint.validated)
        findings.push({
          id: "constraint:" + constraint.id,
          level: "warning",
          title: "Unvalidated constraint",
          detail: `${table.schema}.${table.name}: ${constraint.name} has not been validated against existing rows.`,
          selection: {
            kind: "constraint",
            tableId: table.id,
            objectId: constraint.id,
          },
        });
    for (const index of table.indexes) {
      const stats = graph.health.indexes.find(
        (item) => item.indexId === index.id && item.tableId === table.id,
      );
      if (stats?.valid === false)
        findings.push({
          id: "invalid:" + index.id,
          level: "warning",
          title: "Invalid index",
          detail: `${table.schema}.${table.name}: ${index.name} is not valid. Investigate the index build before relying on it.`,
          selection: { kind: "index", tableId: table.id, objectId: index.id },
        });
      else if (stats?.scans === 0 && !index.primary)
        findings.push({
          id: "unused:" + index.id,
          level: "info",
          title: "No recorded index scans",
          detail: `${index.name}: statistics show zero scans. This does not establish that the index is unnecessary; constraints, workload and statistics-reset timing matter.`,
          selection: { kind: "index", tableId: table.id, objectId: index.id },
        });
    }
  }
  return findings;
}
export function formatBytes(value: number | null) {
  if (value === null) return "Unknown";
  const units = ["B", "KiB", "MiB", "GiB", "TiB"];
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index++;
  }
  return `${value.toFixed(index ? 1 : 0)} ${units[index]}`;
}
