import type { Table } from "../shared/contracts/catalog.js";
import type { Point } from "./routing.js";
export const TABLE_WIDTH = 340;
export const ROW_HEIGHT = 29;
export function columnHandle(
  name: string,
  side: "source" | "target",
  position?: "left" | "right",
): string {
  return (
    side + ":" + encodeURIComponent(name) + (position ? ":" + position : "")
  );
}
export const TABLE_COLUMN_TOP = 39;
export const TABLE_HEADER_HEIGHT = 37;
export function tableHeight(table: Table): number {
  return 64 + table.columns.length * ROW_HEIGHT;
}
export function columnEndpoint(
  position: Point,
  index: number,
  side: "left" | "right",
  width = TABLE_WIDTH,
): Point {
  return {
    x: position.x + (side === "right" ? width : 0),
    y: position.y + TABLE_COLUMN_TOP + (index + 0.5) * ROW_HEIGHT,
  };
}
