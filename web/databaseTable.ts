import type { TableScope } from "@signalsafe/data-table/configuration";
import type { Connection } from "../shared/contracts/connection.js";
import { COMPACT_TABLE_THEME } from "./tableViewPreferences.js";
export const DATABASE_TABLE_DEFAULTS = {
  pageSize: 25,
  pageSizes: [25, 50, 100],
  theme: COMPACT_TABLE_THEME,
};
export function connectionTableScope(
  connection: Connection,
  level: "database" | "server" = "database",
): TableScope {
  return {
    application: "database-graph",
    user: connection.username,
    company: JSON.stringify([
      connection.adapter,
      connection.host,
      connection.port,
      level === "server" ? connection.tls : connection.database,
    ]),
  };
}
