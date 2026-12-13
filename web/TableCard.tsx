import { ColumnKeyIcons } from "./ColumnKeyIcons.js";
import type { CSSProperties } from "react";
import { memo } from "react";
import { Handle, Position } from "@xyflow/react";
import type { NodeProps } from "@xyflow/react";
import type { TableNode } from "./relationCanvasTypes.js";
import { TABLE_WIDTH, ROW_HEIGHT, columnHandle } from "./tableGeometry.js";
import { SchemaIcon } from "./SchemaIcon.js";
import type { SchemaIconKind } from "./SchemaIcon.js";
interface TableColorStyle extends CSSProperties {
  "--table-width": string;
  "--table-row-height": string;
  "--bs-body-bg"?: string;
  "--bs-body-color"?: string;
  "--bs-secondary-color"?: string;
}
export const TableCard = memo(function TableCard({
  data,
  selected,
}: NodeProps<TableNode>) {
  const { table } = data;
  const icon = tableIcon(table.kind);
  const colors: TableColorStyle = {
    "--table-width": `${TABLE_WIDTH}px`,
    "--table-row-height": `${ROW_HEIGHT}px`,
    ...(data.groupColors?.background
      ? { "--bs-body-bg": data.groupColors.background }
      : {}),
    ...(data.groupColors?.foreground
      ? {
          "--bs-body-color": data.groupColors.foreground,
          "--bs-secondary-color": data.groupColors.foreground,
        }
      : {}),
  };
  return (
    <section
      style={colors}
      className={"table-card" + (selected ? " is-selected" : "")}
      aria-label={table.schema + "." + table.name}
    >
      <header className="table-heading" title={table.schema + "." + table.name}>
        <SchemaIcon kind={icon} />
        <strong>{data.displayName ?? table.name}</strong>
      </header>
      <div className="column-list">
        {table.columns.map((column) => (
          <button
            type="button"
            className={
              "column-row editor-list-row nodrag" +
              (data.selectedColumn === column.name
                ? " selected selected-column"
                : "")
            }
            aria-label={table.name + "." + column.name}
            onClick={(event) => {
              event.stopPropagation();
              data.onSelectColumn?.(table.id, column.name);
            }}
            key={column.name}
            title={[
              column.type,
              column.nullable ? "Nullable" : "Not null",
              column.primaryKey ? "Primary key" : "",
              column.defaultValue ? "Default: " + column.defaultValue : "",
              column.comment ?? "",
            ]
              .filter(Boolean)
              .join(" · ")}
          >
            <Handle
              type="target"
              position={Position.Left}
              id={columnHandle(column.name, "target")}
              isConnectable={false}
            />
            <Handle
              type="source"
              position={Position.Left}
              id={columnHandle(column.name, "source", "left")}
              isConnectable={false}
            />
            <ColumnKeyIcons
              primaryKey={column.primaryKey}
              foreignKey={
                data.foreignKeyColumns?.includes(column.name) ?? false
              }
            />
            <code>{column.name}</code>
            <span className="column-type">{column.type}</span>
            <Handle
              type="source"
              position={Position.Right}
              id={columnHandle(column.name, "source")}
              isConnectable={false}
            />
            <Handle
              type="target"
              position={Position.Right}
              id={columnHandle(column.name, "target", "right")}
              isConnectable={false}
            />
          </button>
        ))}
      </div>
      <footer>
        {table.kind}
        {data.showIndexes !== false && (
          <span>{table.indexes.length} indexes</span>
        )}
      </footer>
    </section>
  );
});

function tableIcon(kind: TableNode["data"]["table"]["kind"]): SchemaIconKind {
  if (kind === "view") return "view";
  if (kind === "materialized view") return "materializedView";
  return "table";
}
