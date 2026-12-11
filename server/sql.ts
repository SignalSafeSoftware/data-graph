import { Buffer } from "node:buffer";
import { RESULT_LIMITS, resultCellLimit } from "../shared/resultRows.js";
import { singleResultStatement } from "./sqlStatement.js";
import type { DatabaseClient } from "./client.js";
import type { Connection } from "../shared/contracts.js";
import { sqlResultSchema } from "../shared/sql.js";
export function resultQuery(sql: string, mysql = false): string {
  const statement = singleResultStatement(sql, mysql);
  if (!statement) throw new Error("Enter a SELECT query.");
  // A derived table accepts a single result-producing query, never a statement batch.
  return `SELECT * FROM (\n${statement}\n) AS signalsafe_query_result LIMIT ${RESULT_LIMITS.rows + 1}`;
}
function cellText(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return Buffer.from(value).toString("hex");
  switch (typeof value) {
    case "object":
      return JSON.stringify(value);
    case "string":
      return value;
    case "number":
    case "bigint":
    case "boolean":
    case "symbol":
      return value.toString();
    case "function":
      return Function.prototype.toString.call(value);
    case "undefined":
      return "undefined";
    default:
      throw new Error("Unsupported database result value.");
  }
}
function cell(value: unknown, limit: number): string | null {
  if (value === null || value === undefined) return null;
  const text = cellText(value);
  return text.length > limit ? text.slice(0, limit) + "…" : text;
}
export async function executeSql(
  client: DatabaseClient,
  connection: Connection,
  sql: string,
) {
  const query = resultQuery(sql, connection.adapter === "mysql");
  const started = performance.now();
  const postgres = connection.adapter === "postgresql";
  if (postgres) {
    await client.query("BEGIN READ ONLY");
    await client.query("SET LOCAL statement_timeout = '10000'");
  } else {
    await client.query(
      /mariadb/i.test(connection.serverVersion)
        ? "SET SESSION max_statement_time = 10"
        : "SET SESSION max_execution_time = 10000",
    );
    await client.query("START TRANSACTION READ ONLY");
  }
  try {
    const result = await client.query(query);
    const columns =
      result.fields?.map((field) => field.name) ??
      Object.keys(result.rows[0] ?? {});
    if (columns.length > RESULT_LIMITS.columns)
      throw new Error(
        "Query returns more than 200 columns. Select fewer columns.",
      );
    if (new Set(columns).size !== columns.length)
      throw new Error("Use unique aliases for columns with duplicate names.");
    const limit = resultCellLimit(columns.length, RESULT_LIMITS.rows);
    const rows = result.rows
      .slice(0, RESULT_LIMITS.rows)
      .map((row) => columns.map((name) => cell(row[name], limit)));
    return sqlResultSchema.parse({
      columns,
      rows,
      hasMore: result.rows.length > RESULT_LIMITS.rows,
      truncated: rows.some((row) =>
        row.some((value) => value !== null && value.length > limit),
      ),
      durationMs: performance.now() - started,
    });
  } finally {
    await client.query("ROLLBACK");
  }
}
