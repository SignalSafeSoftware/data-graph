export type GroupOrientation = "rows" | "columns" | "grid";
export interface GroupBounds {
  key: string;
  label: string;
  count: number;
  x: number;
  y: number;
  width: number;
  height: number;
  hidden: boolean;
}
