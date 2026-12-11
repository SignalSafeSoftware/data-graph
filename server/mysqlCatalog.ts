import { readMysqlAccess } from "./mysqlAccess.js";
import { connectionSchema, graphSchema } from "../shared/contracts.js";
import type {
  DatabaseGraph,
  Table,
  ForeignKey,
  CatalogObject,
} from "../shared/contracts.js";
import type { MetadataAdapter } from "./adapter.js";
import type { DatabaseClient } from "./client.js";
function value(row: Record<string, unknown>, key: string): string {
  const raw = row[key];
  if (raw === null) return "";
  switch (typeof raw) {
    case "object":
      return JSON.stringify(raw);
    case "string":
      return raw;
    case "number":
    case "bigint":
    case "boolean":
    case "symbol":
      return raw.toString();
    case "function":
      return Function.prototype.toString.call(raw);
    case "undefined":
      return "";
    default:
      throw new Error("Unsupported MySQL catalog value.");
  }
}
function number(row: Record<string, unknown>, key: string): number | null {
  const raw = row[key];
  if (raw === null || raw === undefined) return null;
  const result = Number(raw);
  return Number.isFinite(result) && result >= 0 ? result : null;
}
function relationId(schema: string, name: string) {
  return JSON.stringify([schema, name]);
}
function identifier(name: string) {
  return "`" + name.replaceAll("`", "``") + "`";
}
type CatalogRow = Record<string, unknown>;
interface TableCatalog {
  database: string;
  columnRows: CatalogRow[];
  indexRows: CatalogRow[];
  constraintRows: CatalogRow[];
  checks: CatalogRow[];
  views: CatalogRow[];
  visible: Set<string>;
}
function namedParts(rows: CatalogRow[], table: string, name: string) {
  return rows.filter(
    (item) =>
      value(item, "tableName") === table && value(item, "name") === name,
  );
}
function indexKind(name: string, first: CatalogRow): string {
  if (name === "PRIMARY") return "PRIMARY KEY";
  return number(first, "nonUnique") === 0 ? "UNIQUE INDEX" : "INDEX";
}
function tableIndexes(
  name: string,
  id: string,
  rows: CatalogRow[],
): Table["indexes"] {
  const indexes: Table["indexes"] = [];
  const names = new Set(
    rows
      .filter((row) => value(row, "tableName") === name)
      .map((row) => value(row, "name")),
  );
  for (const indexName of names) {
    const parts = namedParts(rows, name, indexName);
    const first = parts[0];
    if (!first) continue;
    const columns = parts.map(
      (part) => value(part, "columnName") || "Expression",
    );
    const definitionColumns = parts
      .map(
        (part) =>
          identifier(value(part, "columnName")) +
          (value(part, "collation") === "D" ? " DESC" : ""),
      )
      .join(", ");
    indexes.push({
      id: JSON.stringify([id, indexName]),
      name: indexName,
      columns,
      method: value(first, "method"),
      predicate: null,
      unique: number(first, "nonUnique") === 0,
      primary: indexName === "PRIMARY",
      definition: `${indexKind(indexName, first)} ${identifier(indexName)} (${definitionColumns})`,
    });
  }
  return indexes;
}
function constraintKind(kind: string): Table["constraints"][number]["kind"] {
  if (kind === "PRIMARY KEY") return "primary key";
  if (kind === "FOREIGN KEY") return "foreign key";
  if (kind === "CHECK") return "check";
  return "unique";
}
function constraintDefinition(
  kind: string,
  constraintName: string,
  columns: string[],
  parts: CatalogRow[],
  first: CatalogRow,
  checks: CatalogRow[],
): string {
  if (kind === "CHECK") {
    const check = checks.find((item) => value(item, "name") === constraintName);
    return `CHECK (${value(check ?? {}, "expression")})`;
  }
  if (kind === "FOREIGN KEY") {
    const targetColumns = parts
      .map((part) => identifier(value(part, "targetColumn")))
      .join(", ");
    return `FOREIGN KEY (${columns.map(identifier).join(", ")}) REFERENCES ${identifier(value(first, "targetTable"))} (${targetColumns}) ON DELETE ${value(first, "onDelete")} ON UPDATE ${value(first, "onUpdate")}`;
  }
  return `${kind} (${columns.map(identifier).join(", ")})`;
}
function tableConstraints(
  name: string,
  id: string,
  catalog: TableCatalog,
  foreignKeys: ForeignKey[],
): Table["constraints"] {
  const constraints: Table["constraints"] = [];
  const names = new Set(
    catalog.constraintRows
      .filter((row) => value(row, "tableName") === name)
      .map((row) => value(row, "name")),
  );
  for (const constraintName of names) {
    const parts = namedParts(catalog.constraintRows, name, constraintName);
    const first = parts[0];
    if (!first) continue;
    const kind = value(first, "kind");
    const columns = parts
      .map((part) => value(part, "columnName"))
      .filter(Boolean);
    const targetTable = value(first, "targetTable");
    // Do not expose foreign-key endpoints outside this visible database snapshot.
    if (
      kind === "FOREIGN KEY" &&
      (value(first, "targetSchema") !== catalog.database ||
        !catalog.visible.has(targetTable))
    )
      continue;
    const targetId =
      kind === "FOREIGN KEY" ? relationId(catalog.database, targetTable) : null;
    const definition = constraintDefinition(
      kind,
      constraintName,
      columns,
      parts,
      first,
      catalog.checks,
    );
    const constraintId = JSON.stringify([id, constraintName]);
    constraints.push({
      id: constraintId,
      name: constraintName,
      kind: constraintKind(kind),
      columns,
      definition,
      deferrable: false,
      initiallyDeferred: false,
      validated: true,
      referencedTableId: targetId,
    });
    if (targetId)
      foreignKeys.push({
        id: constraintId,
        name: constraintName,
        source: id,
        target: targetId,
        sourceColumns: columns,
        targetColumns: parts.map((part) => value(part, "targetColumn")),
        onDelete: value(first, "onDelete"),
        onUpdate: value(first, "onUpdate"),
        definition,
      });
  }
  return constraints;
}
function catalogTable(
  row: CatalogRow,
  catalog: TableCatalog,
  foreignKeys: ForeignKey[],
): Table {
  const name = value(row, "name");
  const id = relationId(catalog.database, name);
  const view = catalog.views.find((item) => value(item, "name") === name);
  return {
    id,
    schema: catalog.database,
    name,
    kind: value(row, "kind") === "VIEW" ? "view" : "table",
    comment: value(row, "comment") || null,
    indexes: tableIndexes(name, id, catalog.indexRows),
    constraints: tableConstraints(name, id, catalog, foreignKeys),
    definition: value(view ?? {}, "definition") || null,
    columns: catalog.columnRows
      .filter((column) => value(column, "tableName") === name)
      .map((column) => ({
        name: value(column, "name"),
        type: value(column, "dataType"),
        nullable: value(column, "nullable") === "YES",
        primaryKey: value(column, "keyType") === "PRI",
        defaultValue:
          column["defaultValue"] === null
            ? null
            : value(column, "defaultValue"),
        comment: value(column, "comment") || null,
        identity: value(column, "extra").includes("auto_increment") ? "d" : "",
        generated: value(column, "generated"),
      })),
  };
}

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
      const relationRows = (
        await client.query(
          "SELECT TABLE_NAME name,TABLE_TYPE kind,TABLE_COMMENT comment,TABLE_ROWS estimatedRows,DATA_LENGTH dataBytes,INDEX_LENGTH indexBytes FROM information_schema.TABLES WHERE TABLE_SCHEMA=? ORDER BY TABLE_NAME",
          [db],
        )
      ).rows;
      const columnRows = (
        await client.query(
          "SELECT TABLE_NAME tableName,COLUMN_NAME name,COLUMN_TYPE dataType,IS_NULLABLE nullable,COLUMN_KEY keyType,COLUMN_DEFAULT defaultValue,COLUMN_COMMENT comment,EXTRA extra,GENERATION_EXPRESSION AS `generated` FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? ORDER BY TABLE_NAME,ORDINAL_POSITION",
          [db],
        )
      ).rows;
      const indexRows = (
        await client.query(
          "SELECT TABLE_NAME tableName,INDEX_NAME name,NON_UNIQUE nonUnique,SEQ_IN_INDEX ordinal,COLUMN_NAME columnName,INDEX_TYPE method,COLLATION collation FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=? ORDER BY TABLE_NAME,INDEX_NAME,SEQ_IN_INDEX",
          [db],
        )
      ).rows;
      const constraintRows = (
        await client.query(
          "SELECT tc.TABLE_NAME tableName,tc.CONSTRAINT_NAME name,tc.CONSTRAINT_TYPE kind,k.COLUMN_NAME columnName,k.ORDINAL_POSITION ordinal,k.REFERENCED_TABLE_SCHEMA targetSchema,k.REFERENCED_TABLE_NAME targetTable,k.REFERENCED_COLUMN_NAME targetColumn,rc.UPDATE_RULE onUpdate,rc.DELETE_RULE onDelete FROM information_schema.TABLE_CONSTRAINTS tc LEFT JOIN information_schema.KEY_COLUMN_USAGE k ON k.CONSTRAINT_SCHEMA=tc.CONSTRAINT_SCHEMA AND k.TABLE_NAME=tc.TABLE_NAME AND k.CONSTRAINT_NAME=tc.CONSTRAINT_NAME LEFT JOIN information_schema.REFERENTIAL_CONSTRAINTS rc ON rc.CONSTRAINT_SCHEMA=tc.CONSTRAINT_SCHEMA AND rc.TABLE_NAME=tc.TABLE_NAME AND rc.CONSTRAINT_NAME=tc.CONSTRAINT_NAME WHERE tc.CONSTRAINT_SCHEMA=? ORDER BY tc.TABLE_NAME,tc.CONSTRAINT_NAME,k.ORDINAL_POSITION",
          [db],
        )
      ).rows;
      const checks = (
        await client.query(
          "SELECT CONSTRAINT_NAME name,CHECK_CLAUSE expression FROM information_schema.CHECK_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=?",
          [db],
        )
      ).rows;
      const views = (
        await client.query(
          "SELECT TABLE_NAME name,VIEW_DEFINITION definition FROM information_schema.VIEWS WHERE TABLE_SCHEMA=?",
          [db],
        )
      ).rows;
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
      const routines = (
        await client.query(
          "SELECT ROUTINE_NAME name,ROUTINE_TYPE kind,ROUTINE_DEFINITION definition,DTD_IDENTIFIER returnsType,SECURITY_TYPE securityType FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA=? ORDER BY ROUTINE_NAME",
          [db],
        )
      ).rows;
      const triggers = (
        await client.query(
          "SELECT TRIGGER_NAME name,EVENT_OBJECT_TABLE tableName,ACTION_STATEMENT definition,ACTION_TIMING timing,EVENT_MANIPULATION AS `event` FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=? ORDER BY TRIGGER_NAME",
          [db],
        )
      ).rows;
      const objects: CatalogObject[] = [
        ...routines.map((row): CatalogObject => ({
          id: value(row, "kind").toLowerCase() + ":" + value(row, "name"),
          kind: value(row, "kind") === "PROCEDURE" ? "procedure" : "function",
          schema: db,
          name: value(row, "name"),
          identity: value(row, "name"),
          tableId: null,
          definition: value(row, "definition") || null,
          attributes: [
            { name: "Returns", value: value(row, "returnsType") || null },
            { name: "Security", value: value(row, "securityType") },
          ],
          policy: null,
        })),
        ...triggers
          .filter((row) => visible.has(value(row, "tableName")))
          .map((row): CatalogObject => ({
            id: "trigger:" + value(row, "name"),
            kind: "trigger",
            schema: db,
            name: value(row, "name"),
            identity: value(row, "tableName") + "." + value(row, "name"),
            tableId: relationId(db, value(row, "tableName")),
            definition: value(row, "definition") || null,
            attributes: [
              { name: "Timing", value: value(row, "timing") },
              { name: "Event", value: value(row, "event") },
            ],
            policy: null,
          })),
      ];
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
            .map((row) => ({
              tableId: relationId(db, value(row, "name")),
              sizeBytes:
                number(row, "dataBytes") === null
                  ? null
                  : (number(row, "dataBytes") ?? 0) +
                    (number(row, "indexBytes") ?? 0),
              estimatedRows: number(row, "estimatedRows"),
              lastAnalyze: null,
            })),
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
