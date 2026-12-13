import type { DatabaseGraph } from "../shared/contracts/graph.js";
import type { Table } from "../shared/contracts/catalog.js";
import type { TableNode, Relationship } from "./relationCanvasTypes.js";
import type { Point, Obstacle } from "./routing.js";
import {
  TABLE_WIDTH,
  tableHeight,
  columnHandle,
  columnEndpoint,
} from "./tableGeometry.js";
import { MarkerType } from "@xyflow/react";
import { orthogonalRoute, routeLabel, routingPort } from "./routing.js";
interface RelationshipRouting {
  obstacles: Obstacle[];
  congestion: Map<string, number>;
  labels: Obstacle[];
  lane: number;
}
function columnPoint(
  node: TableNode | undefined,
  index: number,
  side: "left" | "right",
): Point | undefined {
  if (!node) return undefined;
  return columnEndpoint(node.position, index, side, node.measured?.width);
}
function columnPort(
  point: Point | undefined,
  index: number,
  side: "left" | "right",
  routing: RelationshipRouting,
) {
  if (!point || index < 0) return undefined;
  return routingPort(point, side, routing.obstacles, routing.lane);
}
function relationshipRoute(
  sourceNode: TableNode | undefined,
  targetNode: TableNode | undefined,
  column: string,
  target: string,
  name: string,
  routing: RelationshipRouting,
) {
  const reverse =
    !!sourceNode &&
    !!targetNode &&
    sourceNode.position.x > targetNode.position.x;
  const sourceIndex =
    sourceNode?.data.table.columns.findIndex((item) => item.name === column) ??
    -1;
  const targetIndex =
    targetNode?.data.table.columns.findIndex((item) => item.name === target) ??
    -1;
  const sourceSide = reverse ? "left" : "right",
    targetSide = reverse ? "right" : "left";
  const sourcePoint = columnPoint(sourceNode, sourceIndex, sourceSide),
    targetPoint = columnPoint(targetNode, targetIndex, targetSide);
  const sourcePort = columnPort(sourcePoint, sourceIndex, sourceSide, routing),
    targetPort = columnPort(targetPoint, targetIndex, targetSide, routing);
  const route =
    sourcePort && targetPort
      ? orthogonalRoute(
          sourcePort,
          targetPort,
          routing.obstacles,
          routing.lane++,
          routing.congestion,
        )
      : [];
  const labelPoints =
    sourcePoint && targetPoint ? [sourcePoint, ...route, targetPoint] : route;
  const label = routeLabel(
    labelPoints,
    routing.obstacles,
    routing.labels,
    name,
  );
  return { reverse, route, label };
}
export function createEdges(
  graph: DatabaseGraph,
  tables: Table[],
  selected: string | null,
  nodes: TableNode[] = [],
): Relationship[] {
  const ids = new Set(tables.map((t) => t.id));
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const obstacles: Obstacle[] = nodes
    .filter((node) => !node.hidden && ids.has(node.id))
    .map((node) => ({
      x: node.position.x,
      y: node.position.y,
      width: node.measured?.width ?? TABLE_WIDTH,
      height: node.measured?.height ?? tableHeight(node.data.table),
    }));
  const routing: RelationshipRouting = {
    obstacles,
    congestion: new Map(),
    labels: [],
    lane: 0,
  };
  return graph.foreignKeys
    .filter((f) => ids.has(f.source) && ids.has(f.target))
    .flatMap((f) =>
      f.sourceColumns.map((column, index) => {
        const target = f.targetColumns[index];
        if (target === undefined) throw new Error("Incomplete foreign key");
        const highlighted = f.source === selected || f.target === selected;
        const { reverse, route, label } = relationshipRoute(
          byId.get(f.source),
          byId.get(f.target),
          column,
          target,
          f.name,
          routing,
        );
        return {
          id: f.id + ":" + index,
          source: f.source,
          target: f.target,
          sourceHandle: columnHandle(
            column,
            "source",
            reverse ? "left" : undefined,
          ),
          targetHandle: columnHandle(
            target,
            "target",
            reverse ? "right" : undefined,
          ),
          type: "relationship",
          markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
          style: {
            stroke: highlighted ? "var(--bs-primary)" : "var(--bs-body-color)",
            strokeWidth: highlighted ? 2.5 : 1.8,
            opacity: selected && !highlighted ? 0.25 : 1,
          },
          data: {
            foreignKey: f,
            ...(route.length ? { route } : {}),
            ...(label ? { label } : {}),
          },
          ariaLabel: f.name + ": " + column + " references " + target,
        };
      }),
    );
}
