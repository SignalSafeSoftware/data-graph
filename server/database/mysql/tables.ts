import type { Table, ForeignKey } from "../../../shared/contracts/catalog.js";
import { value, number } from "./values.js";
export function relationId(schema: string, name: string) {
  return JSON.stringify([schema, name]);
}
function identifier(name: string) {
  return "`" + name.replaceAll("`", "``") + "`";
}
type CatalogRow = Record<string, unknown>;
export interface TableCatalog {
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
  const seen = new Set<string>();
  for (const first of rows) {
    const indexName = value(first, "name");
    if (value(first, "tableName") !== name || seen.has(indexName)) continue;
    seen.add(indexName);
    const parts = namedParts(rows, name, indexName);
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
  const seen = new Set<string>();
  for (const first of catalog.constraintRows) {
    const constraintName = value(first, "name");
    if (value(first, "tableName") !== name || seen.has(constraintName))
      continue;
    seen.add(constraintName);
    const parts = namedParts(catalog.constraintRows, name, constraintName);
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
export function catalogTable(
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
