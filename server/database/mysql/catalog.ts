import { value, number } from "./values.js";
import { catalogTable, relationId } from "./tables.js";
import type { TableCatalog } from "./tables.js";
import { readMysqlRelations } from "./relations.js";
import { readMysqlObjects } from "./objects.js";
import { readMysqlAccess } from "./access.js";
import { connectionSchema } from "../../../shared/contracts/connection.js";
import { graphSchema } from "../../../shared/contracts/graph.js";
import type { DatabaseGraph } from "../../../shared/contracts/graph.js";
import type { ForeignKey } from "../../../shared/contracts/catalog.js";
import type { MetadataAdapter } from "../adapter.js";
import type { DatabaseClient } from "../client.js";
export const mysqlAdapter: MetadataAdapter = {
  provider: {
    engine: "mysql",
    label: "MySQL / MariaDB",
    readOnly: true,
    capabilities: {
      users: true,
      roles: true,
      memberships: true,
      permissions: true,
      views: true,
      materializedViews: false,
      viewDefinitions: true,
      indexes: true,
      constraints: ["primary key", "foreign key", "unique", "check"],
      objects: ["function", "procedure", "trigger"],
      dependencies: true,
      health: true,
    },
  },
  async readConnection(client, login) {
    const row = (
      await client.query(
        "SELECT COALESCE(DATABASE(), '') AS `database`, VERSION() AS serverVersion",
      )
    ).rows[0];
    return connectionSchema.parse({
      ...row,
      adapter: login.adapter,
      username: login.username,
      host: login.host,
      port: login.port,
      tls: login.tls,
    });
  },
  async readGraph(client, connection): Promise<DatabaseGraph> {
    await client.query("START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY");
    try {
      const db = connection.database;
      const {
        relationRows,
        columnRows,
        indexRows,
        constraintRows,
        checks,
        views,
      } = await readMysqlRelations(client, db);
      const foreignKeys: ForeignKey[] = [];
      const visible = new Set(relationRows.map((row) => value(row, "name")));
      const catalog: TableCatalog = {
        database: db,
        columnRows,
        indexRows,
        constraintRows,
        checks,
        views,
        visible,
      };
      const tables = relationRows.map((row) =>
        catalogTable(row, catalog, foreignKeys),
      );
      const objects = await readMysqlObjects(client, db, visible);
      const dependencies = foreignKeys.map((key) => ({
        id: "fk:" + key.id,
        source: "relation:" + key.source,
        target: "relation:" + key.target,
        kind: "foreign key" as const,
        name: key.name,
      }));
      // MySQL dependency discovery is limited to declared FKs and trigger attachments; no SQL-text guessing.
      const attachments = objects
        .filter((object) => object.tableId)
        .map((object) => ({
          id: "attachment:" + object.id,
          source: object.id,
          target: "relation:" + object.tableId,
          kind: "trigger" as const,
          name: "Attached to",
        }));
      const graph = graphSchema.parse({
        connection,
        provider: this.provider,
        capturedAt: new Date().toISOString(),
        tables,
        foreignKeys,
        objects,
        dependencies: [...dependencies, ...attachments],
        access: await readMysqlAccess(
          client,
          tables,
          db,
          /mariadb/i.test(connection.serverVersion),
          connection.serverVersion,
        ),
        health: {
          statsResetAt: null,
          relations: relationRows
            .filter((row) => value(row, "kind") !== "VIEW")
            .map((row) => {
              const dataBytes = number(row, "dataBytes");
              return {
                tableId: relationId(db, value(row, "name")),
                sizeBytes:
                  dataBytes === null
                    ? null
                    : dataBytes + (number(row, "indexBytes") ?? 0),
                estimatedRows: number(row, "estimatedRows"),
                lastAnalyze: null,
              };
            }),
          indexes: tables.flatMap((table) =>
            table.indexes.map((index) => ({
              tableId: table.id,
              indexId: index.id,
              scans: null,
              sizeBytes: null,
              valid: null,
            })),
          ),
        },
      });
      await client.query("COMMIT");
      return graph;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    }
  },
};
export async function mysqlDatabaseNames(client: DatabaseClient) {
  return (
    await client.query(
      "SELECT SCHEMA_NAME AS name FROM information_schema.SCHEMATA WHERE SCHEMA_NAME NOT IN ('information_schema','mysql','performance_schema','sys') ORDER BY SCHEMA_NAME",
    )
  ).rows;
}
