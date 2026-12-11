import { MysqlClient } from "./mysqlClient.js";
import type { DatabaseClient } from "./client.js";
import { Client } from "pg";
import type { Login } from "../shared/contracts.js";
export function databaseClient(login: Login): DatabaseClient {
  if (login.adapter === "mysql") return new MysqlClient(login);
  const client = new Client({
    host: login.host,
    port: login.port,
    database: login.database || "postgres",
    user: login.username,
    password: login.password,
    ssl: login.tls === "verify-full" ? { rejectUnauthorized: true } : false,
    connectionTimeoutMillis: 2500,
    query_timeout: 15000,
    application_name: "signalsafe-database-graph",
    options:
      "-c default_transaction_read_only=on -c statement_timeout=15000 -c idle_in_transaction_session_timeout=20000",
  });
  client.on("error", () => undefined);
  return {
    connect: () => client.connect(),
    end: () => client.end(),
    on: (event, listener) => client.on(event, listener),
    query: async (sql, values = []) => {
      // Extended protocol rejects statement batches at the database boundary.
      const query = { text: sql, values, queryMode: "extended" };
      const result = await client.query<Record<string, unknown>>(query);
      return {
        rows: result.rows,
        fields: result.fields.map(({ name }) => ({ name })),
      };
    },
  };
}
