import { resultCellLimit } from "../shared/resultRows.js";
import type { DatabaseClient } from "./client.js";
import type { DatabaseGraph } from "../shared/contracts.js";
import { dataRequestSchema, dataResponseSchema } from "../shared/data.js";
import type { DataRequest } from "../shared/data.js";
export function dataQuery(graph: DatabaseGraph, input: DataRequest) {
  const request = dataRequestSchema.parse(input);
  const table = graph.tables.find((item) => item.id === request.tableId);
  if (!table) throw new Error("Choose an available table or view.");
  const mysql = graph.connection.adapter === "mysql";
  const quote = (name: string) =>
    mysql
      ? "`" + name.replaceAll("`", "``") + "`"
      : '"' + name.replaceAll('"', '""') + '"';
  function column(name: string) {
    if (!table?.columns.some((item) => item.name === name))
      throw new Error("Unknown column.");
    return quote(name);
  }
  const values: unknown[] = [];
  function bind(value: unknown) {
    values.push(value);
    return mysql ? "?" : "$" + values.length;
  }
  const text = (name: string) =>
    `CAST(${column(name)} AS ${mysql ? "CHAR" : "text"})`;
  const conditions = request.filters.map((filter) => {
    const name = column(filter.column);
    if (filter.operator === "isNull") return `${name} IS NULL`;
    if (filter.operator === "isNotNull") return `${name} IS NOT NULL`;
    if (filter.operator === "contains" || filter.operator === "startsWith") {
      const escaped = filter.value
        .replaceAll("!", "!!")
        .replaceAll("%", "!%")
        .replaceAll("_", "!_");
      return `${text(filter.column)} LIKE ${bind((filter.operator === "contains" ? "%" : "") + escaped + "%")} ESCAPE '!'`;
    }
    const operators = {
      equals: "=",
      notEquals: "<>",
      greaterThan: ">",
      lessThan: "<",
    };
    return `${name} ${operators[filter.operator]} ${bind(filter.value)}`;
  });
  const sort = [...request.sort];
  for (const key of table.columns.filter((item) => item.primaryKey))
    if (!sort.some((item) => item.column === key.name))
      sort.push({ column: key.name, direction: "asc" });
  if (!sort.length && table.columns[0])
    sort.push({ column: table.columns[0].name, direction: "asc" });
  const ordering = sort.map((item) => {
    const type = table.columns.find((col) => col.name === item.column)?.type;
    const expression =
      type === "json" ? text(item.column) : column(item.column);
    return `${expression} ${item.direction === "asc" ? "ASC" : "DESC"}`;
  });
  const cellLimit = resultCellLimit(request.columns.length, request.limit);
  const selected = request.columns.map(
    (name, index) =>
      `LEFT(${text(name)}, ${cellLimit + 1}) AS ${quote("cell_" + index)}`,
  );
  const sql = `SELECT ${selected.join(", ")} FROM ${quote(table.schema)}.${quote(table.name)}${conditions.length ? " WHERE " + conditions.join(" AND ") : ""}${ordering.length ? " ORDER BY " + ordering.join(", ") : ""} LIMIT ${bind(request.limit + 1)} OFFSET ${bind(request.offset)}`;
  return { sql, values, cellLimit };
}
export async function readData(
  client: DatabaseClient,
  graph: DatabaseGraph,
  input: DataRequest,
) {
  const query = dataQuery(graph, input);
  const result = await client.query(query.sql, query.values);
  return dataResponseSchema.parse({
    columns: input.columns,
    rows: result.rows.slice(0, input.limit).map((row) =>
      input.columns.map((_, index) => {
        const value = row["cell_" + index];
        if (value === null) return null;
        if (typeof value !== "string")
          throw new Error("Unexpected database value.");
        return value.length > query.cellLimit
          ? value.slice(0, query.cellLimit) + "…"
          : value;
      }),
    ),
    hasMore: result.rows.length > input.limit,
    truncated: result.rows
      .slice(0, input.limit)
      .some((row) =>
        Object.values(row).some(
          (value) =>
            typeof value === "string" && value.length > query.cellLimit,
        ),
      ),
    offset: input.offset,
    limit: input.limit,
  });
}
