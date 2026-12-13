import type { DatabaseGraph } from "../../shared/contracts/graph.js";
function md(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("|", String.raw`\|`)
    .replaceAll("\n", " ");
}
export function schemaMarkdown(graph: DatabaseGraph) {
  const lines = [
    `# ${md(graph.connection.database)} schema`,
    `Captured ${graph.capturedAt}. ${graph.provider.label}. Metadata only; no rows.`,
    "",
  ];
  for (const table of graph.tables) {
    lines.push(
      `## ${md(table.schema + "." + table.name)}`,
      `Kind: ${table.kind}`,
      "",
      "| Column | Type | Nullable | Primary key |",
      "|---|---|---|---|",
      ...table.columns.map(
        (column) =>
          `| ${md(column.name)} | ${md(column.type)} | ${column.nullable ? "Yes" : "No"} | ${column.primaryKey ? "Yes" : "No"} |`,
      ),
      "",
    );
  }
  for (const object of graph.objects)
    lines.push(
      `## ${md(object.kind + ": " + object.schema + "." + object.identity)}`,
      ...object.attributes.map(
        (item) => `- ${md(item.name)}: ${md(item.value ?? "Unknown")}`,
      ),
      "",
    );
  return lines.join("\n");
}
