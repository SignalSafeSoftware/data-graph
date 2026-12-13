import { readPostgresExtras } from "./extras.js";
import { readAccess } from "./access.js";
import type { MetadataAdapter } from "../adapter.js";
import type { DatabaseClient } from "../client.js";
import { z } from "zod";
import {
  catalogObjectKinds,
  foreignKeySchema,
  tableSchema,
} from "../../../shared/contracts/catalog.js";
import { connectionSchema } from "../../../shared/contracts/connection.js";
import { graphSchema } from "../../../shared/contracts/graph.js";
import type {
  Connection,
  Login,
} from "../../../shared/contracts/connection.js";
import type { DatabaseGraph } from "../../../shared/contracts/graph.js";
import type { DatabaseProvider } from "../../../shared/contracts/catalog.js";

export const postgresProvider: DatabaseProvider = {
  engine: "postgresql",
  label: "PostgreSQL",
  readOnly: true,
  capabilities: {
    objects: [...catalogObjectKinds],
    dependencies: true,
    health: true,
    users: true,
    roles: true,
    memberships: true,
    permissions: true,
    views: true,
    materializedViews: true,
    viewDefinitions: true,
    indexes: true,
    constraints: ["primary key", "foreign key", "unique", "check", "exclusion"],
  },
};

// OID-based identities preserve quoted names and identical names across schemas.
// Catalog reads are fixed SQL; no login field or identifier is interpolated.
const TABLES = `SELECT c.oid::text AS id, n.nspname AS schema, c.relname AS name,
 CASE c.relkind WHEN 'p' THEN 'partitioned' WHEN 'v' THEN 'view' WHEN 'm' THEN 'materialized view' WHEN 'f' THEN 'foreign table' ELSE 'table' END AS kind,
 obj_description(c.oid,'pg_class') AS comment,
 CASE WHEN c.relkind IN ('v','m') AND pg_has_role(c.relowner,'USAGE') THEN pg_get_viewdef(c.oid,true) ELSE NULL END AS definition,
 COALESCE((SELECT json_agg(json_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod),
 'nullable',NOT a.attnotnull,'primaryKey',EXISTS(SELECT 1 FROM pg_constraint pk WHERE pk.conrelid=c.oid AND pk.contype='p' AND a.attnum=ANY(pk.conkey)),
 'defaultValue',pg_get_expr(d.adbin,d.adrelid),'comment',col_description(c.oid,a.attnum),'identity',a.attidentity,'generated',a.attgenerated) ORDER BY a.attnum)
 FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
 WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),'[]'::json) AS columns,
 COALESCE((SELECT json_agg(json_build_object('id',ic.oid::text,'method',am.amname,
 'columns',ARRAY(SELECT pg_get_indexdef(i.indexrelid,k,true) FROM generate_series(1,i.indnatts) k),
 'predicate',pg_get_expr(i.indpred,i.indrelid),'name',ic.relname,'definition',pg_get_indexdef(i.indexrelid),'unique',i.indisunique,'primary',i.indisprimary) ORDER BY ic.relname)
 FROM pg_index i JOIN pg_class ic ON ic.oid=i.indexrelid JOIN pg_am am ON am.oid=ic.relam WHERE i.indrelid=c.oid),'[]'::json) AS indexes,
 COALESCE((SELECT json_agg(json_build_object(
 'id',con.oid::text,'name',con.conname,
 'kind',CASE con.contype WHEN 'p' THEN 'primary key' WHEN 'f' THEN 'foreign key' WHEN 'u' THEN 'unique' WHEN 'c' THEN 'check' WHEN 'x' THEN 'exclusion' END,
 'columns',ARRAY(SELECT a.attname::text FROM unnest(con.conkey) WITH ORDINALITY k(num,ord) JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum=k.num ORDER BY k.ord),
 'definition',pg_get_constraintdef(con.oid,true),'deferrable',con.condeferrable,'initiallyDeferred',con.condeferred,'validated',con.convalidated,
 'referencedTableId',CASE WHEN con.contype='f' THEN con.confrelid::text ELSE NULL END) ORDER BY con.conname)
 FROM pg_constraint con WHERE con.conrelid=c.oid AND con.contype IN ('p','f','u','c','x')),'[]'::json) AS constraints
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE c.relkind IN ('r','p','v','m','f') AND n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname !~ '^pg_toast' AND n.nspname !~ '^pg_temp'
 AND (has_table_privilege(c.oid,'SELECT') OR has_any_column_privilege(c.oid,'SELECT')) ORDER BY n.nspname,c.relname`;
const FOREIGN_KEYS = `SELECT con.oid::text AS id,con.conname AS name,con.conrelid::text AS source,con.confrelid::text AS target,
 ARRAY(SELECT a.attname::text FROM unnest(con.conkey) WITH ORDINALITY k(num,ord) JOIN pg_attribute a ON a.attrelid=con.conrelid AND a.attnum=k.num ORDER BY k.ord) AS "sourceColumns",
 ARRAY(SELECT a.attname::text FROM unnest(con.confkey) WITH ORDINALITY k(num,ord) JOIN pg_attribute a ON a.attrelid=con.confrelid AND a.attnum=k.num ORDER BY k.ord) AS "targetColumns",
 CASE con.confdeltype WHEN 'a' THEN 'NO ACTION' WHEN 'r' THEN 'RESTRICT' WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN 'SET NULL' ELSE 'SET DEFAULT' END AS "onDelete",
 CASE con.confupdtype WHEN 'a' THEN 'NO ACTION' WHEN 'r' THEN 'RESTRICT' WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN 'SET NULL' ELSE 'SET DEFAULT' END AS "onUpdate",
 pg_get_constraintdef(con.oid) AS definition FROM pg_constraint con WHERE con.contype='f' AND con.conparentid=0 ORDER BY con.oid`;

export async function readConnection(
  client: DatabaseClient,
  login: Login,
): Promise<Connection> {
  const result = await client.query(
    "SELECT current_database() AS database, current_user AS username, current_setting('server_version') AS \"serverVersion\"",
  );
  return connectionSchema.parse({
    ...result.rows[0],
    adapter: login.adapter,
    host: login.host,
    port: login.port,
    tls: login.tls,
  });
}
export async function readGraph(
  client: DatabaseClient,
  connection: Connection,
): Promise<DatabaseGraph> {
  await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    await client.query("SET LOCAL statement_timeout = '15000'");
    const tables = z
      .array(tableSchema)
      .parse((await client.query(TABLES)).rows);
    const allKeys = z
      .array(foreignKeySchema)
      .parse((await client.query(FOREIGN_KEYS)).rows);
    // Never disclose names of relations outside the login's visible table set.
    const ids = new Set(tables.map((t) => t.id));
    const foreignKeys = allKeys.filter(
      (f) => ids.has(f.source) && ids.has(f.target),
    );
    const visibleTables = tables.map((table) => ({
      ...table,
      constraints: table.constraints.filter(
        (constraint) =>
          !constraint.referencedTableId ||
          ids.has(constraint.referencedTableId),
      ),
    }));
    const access = await readAccess(
      client,
      tables.map((table) => table.id),
    );
    const extras = await readPostgresExtras(
      client,
      visibleTables,
      access.objects
        .filter((object) => object.kind === "schema")
        .map((object) => object.name),
      foreignKeys,
    );
    const graph = graphSchema.parse({
      ...extras,
      provider: postgresProvider,
      access,
      connection,
      capturedAt: new Date().toISOString(),
      tables: visibleTables,
      foreignKeys,
    });
    await client.query("COMMIT");
    return graph;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  }
}

export const postgresAdapter: MetadataAdapter = {
  provider: postgresProvider,
  readConnection,
  readGraph,
};
