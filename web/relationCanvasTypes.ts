import type { Node, Edge } from "@xyflow/react";
import type { Table, ForeignKey } from "../shared/contracts/catalog.js";
import type { Point, RouteLabel } from "./routing.js";
export type TableNode = Node<
  {
    table: Table;
    displayName?: string;
    groupColors?: { background?: string; foreground?: string };
    showIndexes?: boolean;
    foreignKeyColumns?: string[];
    layoutKey?: string;
    selectedColumn?: string | null;
    onSelectColumn?: (tableId: string, column: string) => void;
  },
  "table"
>;
export type Relationship = Edge<
  { foreignKey: ForeignKey; route?: Point[]; label?: RouteLabel },
  "relationship"
>;
