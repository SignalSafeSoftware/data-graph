import type { TableColumn } from "@signalsafe/data-table/configuration";
import type { DatabaseGraph } from "../shared/contracts/graph.js";
import type { Table } from "../shared/contracts/catalog.js";
import { ColumnKeyIcons } from "./ColumnKeyIcons.js";
import { foreignKeyColumns } from "./columnKeys.js";
export function schemaTableColumns(
  table: Table,
  graph: DatabaseGraph,
): TableColumn<Table["columns"][number]>[] {
  const positions = new Map(
    table.columns.map((column, index) => [column.name, index + 1]),
  );
  const foreignKeys = foreignKeyColumns(graph, table.id);
  const keyIconCount = Math.max(
    1,
    ...table.columns.map(
      (column) =>
        Number(column.primaryKey) + Number(foreignKeys.includes(column.name)),
    ),
  );
  const keyWidth = keyIconCount * 16 + (keyIconCount - 1) * 4 + 8;
  return [
    {
      id: "ordinal",
      label: "Position",
      kind: "number",
      hidden: true,
      sortable: false,
      value: (column) => positions.get(column.name) ?? 0,
    },
    {
      id: "keys",
      label: "Key",
      headerVisible: false,
      resizable: false,
      kind: "text",
      value: (column) =>
        [
          column.primaryKey ? "Primary key" : "",
          foreignKeys.includes(column.name) ? "Foreign key" : "",
        ]
          .filter(Boolean)
          .join(", "),
      render: (column) => (
        <ColumnKeyIcons
          primaryKey={column.primaryKey}
          foreignKey={foreignKeys.includes(column.name)}
          ordinary={false}
        />
      ),
      sizing: "auto",
      minWidth: keyWidth,
      maxWidth: keyWidth,
      sortable: false,
    },
    {
      id: "name",
      label: "Column",
      sortable: false,
      kind: "text",
      value: (column) => column.name,
      sizing: "auto",
      minWidth: 130,
      maxWidth: 280,
    },
    {
      id: "type",
      label: "Data type",
      sortable: false,
      kind: "text",
      value: (column) => column.type,
      sizing: "auto",
      minWidth: 150,
      maxWidth: 360,
    },
    {
      id: "nullable",
      label: "Nullable",
      sortable: false,
      kind: "boolean",
      value: (column) => column.nullable,
      sizing: "auto",
      minWidth: 80,
      format: (value) => (value ? "Yes" : "No"),
    },
    {
      id: "default",
      label: "Default",
      sortable: false,
      kind: "text",
      value: (column) => column.defaultValue,
      sizing: "auto",
      minWidth: 100,
      maxWidth: 480,
    },
  ];
}
