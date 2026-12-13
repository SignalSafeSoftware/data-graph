import { mysqlDatabaseNames } from "./mysql/catalog.js";
import { z } from "zod";
import {
  databaseChoiceSchema,
  databasesSchema,
} from "../../shared/contracts/connection.js";
import type { DatabaseChoice } from "../../shared/contracts/connection.js";
import type { Session } from "../sessions.js";
import { databaseClient } from "./connections.js";
const namesSchema = z.array(
  z.strictObject({ name: z.string(), owner: z.string() }),
);
const countsSchema = z.strictObject({
  tables: z.coerce.number().int().nonnegative(),
  relations: z.coerce.number().int().nonnegative(),
  schemas: z.coerce.number().int().nonnegative(),
});
export async function readDatabases(
  session: Session,
): Promise<DatabaseChoice[]> {
  const names = namesSchema.parse(
    session.login.adapter === "mysql"
      ? (await mysqlDatabaseNames(session.client)).map((row) => ({
          ...row,
          owner: "",
        }))
      : (
          await session.client.query(
            `SELECT datname AS name, pg_get_userbyid(datdba) AS owner FROM pg_database WHERE NOT datistemplate AND datallowconn AND has_database_privilege(oid,'CONNECT') ORDER BY datname`,
          )
        ).rows,
  );
  const choices: DatabaseChoice[] = [];
  // Small sequential batches bound extra connections and always close probes.
  async function readBatch(offset: number): Promise<void> {
    if (offset >= names.length) return;
    const batch = await Promise.all(
      names.slice(offset, offset + 3).map(async (database) => {
        const client = databaseClient({
          ...session.login,
          database: database.name,
        });
        try {
          await client.connect();
          const counts = countsSchema.parse(
            (
              await client.query(
                session.login.adapter === "mysql"
                  ? `SELECT CAST(COUNT(*) AS UNSIGNED) AS \`tables\`,CAST(COUNT(*) AS UNSIGNED) AS \`relations\`,CAST(COUNT(DISTINCT TABLE_SCHEMA) AS UNSIGNED) AS \`schemas\` FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()`
                  : `SELECT count(*) FILTER (WHERE n.nspname <> 'archive' AND n.nspname !~ '_archive$' AND c.relname !~ '^alembic_version(_|$)')::integer AS tables, count(*)::integer AS relations,count(DISTINCT n.nspname)::integer AS schemas FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind IN ('r','p','v','m','f') AND n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname !~ '^pg_toast' AND n.nspname !~ '^pg_temp' AND (has_table_privilege(c.oid,'SELECT') OR has_any_column_privilege(c.oid,'SELECT'))`,
              )
            ).rows[0],
          );
          return databaseChoiceSchema.parse({
            ...database,
            ...counts,
            current: database.name === session.connection.database,
            available: true,
          });
        } catch {
          return databaseChoiceSchema.parse({
            ...database,
            current: database.name === session.connection.database,
            tables: null,
            relations: null,
            schemas: null,
            available: false,
          });
        } finally {
          await client.end().catch(() => undefined);
        }
      }),
    );
    choices.push(...batch);
    return readBatch(offset + 3);
  }
  await readBatch(0);
  return databasesSchema.parse(choices);
}
