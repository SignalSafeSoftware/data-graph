import type { DatabaseGraph } from "../../shared/contracts/graph.js";
import type { Table } from "../../shared/contracts/catalog.js";
function quoted(graph: DatabaseGraph, name: string) {
  const quote = graph.connection.adapter === "mysql" ? "`" : '"';
  return quote + name.replaceAll(quote, quote + quote) + quote;
}
function columnGeneration(
  graph: DatabaseGraph,
  column: Table["columns"][number],
): string {
  if (column.generated) {
    let expression = column.generated;
    if (graph.connection.adapter === "postgresql")
      expression = column.defaultValue ?? "";
    return ` GENERATED ALWAYS AS (${expression}) STORED`;
  }
  if (column.identity && graph.connection.adapter === "mysql")
    return " AUTO_INCREMENT";
  if (column.identity && graph.connection.adapter === "postgresql") {
    const mode = column.identity === "a" ? "ALWAYS" : "BY DEFAULT";
    return ` GENERATED ${mode} AS IDENTITY`;
  }
  return column.defaultValue === null ? "" : " DEFAULT " + column.defaultValue;
}
function tableStatements(graph: DatabaseGraph, table: Table): string[] {
  const name = quoted(graph, table.schema) + "." + quoted(graph, table.name);
  if (table.kind === "view" || table.kind === "materialized view") {
    if (!table.definition) return [];
    const kind =
      table.kind === "materialized view" ? "MATERIALIZED VIEW" : "VIEW";
    return [
      `CREATE ${kind} ${name} AS\n${table.definition.replace(/;\s*$/, "")};`,
    ];
  }
  const columns = table.columns.map((column) => {
    const generation = columnGeneration(graph, column);
    const nullable = column.nullable ? "" : " NOT NULL";
    return `  ${quoted(graph, column.name)} ${column.type}${generation}${nullable}`;
  });
  const constraints = table.constraints.map(
    (constraint) =>
      `ALTER TABLE ${name} ADD CONSTRAINT ${quoted(graph, constraint.name)} ${constraint.definition};`,
  );
  const indexes = table.indexes
    .filter(
      (index) =>
        !index.primary &&
        !table.constraints.some(
          (constraint) =>
            constraint.name === index.name && constraint.kind === "unique",
        ),
    )
    .map((index) =>
      graph.connection.adapter === "mysql"
        ? `ALTER TABLE ${name} ADD ${index.definition};`
        : index.definition.replace(/;\s*$/, "") + ";",
    );
  return [
    `CREATE TABLE ${name} (\n${columns.join(",\n")}\n);`,
    ...constraints,
    ...indexes,
  ];
}
export function schemaSql(graph: DatabaseGraph): string {
  const lines = [
    "-- Read-only schema reference; contains no rows or credentials.",
    "-- Review dependency order and dialect before executing these definitions. Routine/trigger bodies and partition bounds may be reference fragments, not complete CREATE statements.",
    ...graph.tables.flatMap((table) => tableStatements(graph, table)),
    ...graph.objects.flatMap((object) =>
      object.definition
        ? [
            `-- ${object.kind}: ${object.schema}.${object.identity}\n${object.definition}`,
          ]
        : [],
    ),
  ];
  return lines.join("\n\n") + "\n";
}
