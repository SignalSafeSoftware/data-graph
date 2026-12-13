import type { DatabaseClient } from "../client.js";
import type { CatalogObject } from "../../../shared/contracts/catalog.js";
import { value } from "./values.js";
import { relationId } from "./tables.js";
export async function readMysqlObjects(
  client: DatabaseClient,
  db: string,
  visible: ReadonlySet<string>,
) {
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
  return objects;
}
