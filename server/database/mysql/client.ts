import { createConnection } from "mysql2/promise";
import type { Connection } from "mysql2/promise";
import { z } from "zod";
import type { Login } from "../../../shared/contracts/connection.js";
import type { DatabaseClient } from "../client.js";
const MYSQL_QUERY_TIMEOUT_MS = 15000;
const rowsSchema = z.array(z.record(z.string(), z.unknown()));
export class MysqlClient implements DatabaseClient {
  private connection: Connection | undefined;
  private readonly listeners: ((error: Error) => void)[] = [];
  constructor(private readonly login: Login) {}
  on(_event: "error", listener: (error: Error) => void) {
    this.listeners.push(listener);
    return this;
  }
  async connect() {
    this.connection = await createConnection({
      host: this.login.host,
      port: this.login.port,
      ...(this.login.database ? { database: this.login.database } : {}),
      user: this.login.username,
      password: this.login.password,
      connectTimeout: 2500,
      dateStrings: true,
      supportBigNumbers: true,
      bigNumberStrings: true,
      multipleStatements: false,
      ...(this.login.tls === "verify-full"
        ? { ssl: { rejectUnauthorized: true, verifyIdentity: true } }
        : {}),
    });
    this.connection.on("error", (error: Error) => {
      for (const listener of this.listeners) listener(error);
    });
    await this.query("SET SESSION TRANSACTION READ ONLY");
  }
  async query(sql: string, values: unknown[] = []) {
    if (!this.connection) throw new Error("Connection is closed");
    // Bind data through the binary protocol, independent of SQL string-escape modes.
    // Unparameterized metadata and console statements retain text-protocol support.
    const [result, fields] = values.length
      ? await this.connection.execute({
          sql,
          values,
          timeout: MYSQL_QUERY_TIMEOUT_MS,
        })
      : await this.connection.query({
          sql,
          values,
          timeout: MYSQL_QUERY_TIMEOUT_MS,
        });
    return {
      rows: Array.isArray(result) ? rowsSchema.parse(result) : [],
      fields: fields?.map((field) => ({ name: field.name })) ?? [],
    };
  }
  async end() {
    const connection = this.connection;
    this.connection = undefined;
    if (connection) await connection.end();
  }
}
