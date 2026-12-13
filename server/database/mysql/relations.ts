import type { DatabaseClient } from "../client.js";
export async function readMysqlRelations(client: DatabaseClient, db: string) {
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
  return { relationRows, columnRows, indexRows, constraintRows, checks, views };
}
