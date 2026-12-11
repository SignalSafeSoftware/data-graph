import {
  groupCaption,
  paddedGroupBounds,
  GROUP_HEADER_SPACE,
} from "./canvasGroupGeometry.js";
import { packCanvasGroups } from "./canvasPacking.js";
import { filterAccess } from "./access.js";
import { orthogonalRoute, routeLabel, routingPort } from "./routing.js";
import type { Point, Obstacle, RouteLabel } from "./routing.js";
import type { ForeignKey } from "../shared/contracts.js";
import { tableGroups } from "./grouping.js";
import type { Grouping, TableGroup } from "./grouping.js";
import dagre from "@dagrejs/dagre";
import { MarkerType } from "@xyflow/react";
import type { Node, Edge } from "@xyflow/react";
import type { DatabaseGraph, Table } from "../shared/contracts.js";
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
function layoutGrouping(grouping: Grouping) {
  return {
    enabled: grouping.enabled,
    rules: grouping.rules
      .filter((rule) => rule.enabled !== false)
      .map((rule) => ({
        prefix: rule.prefix,
        label: rule.label,
      })),
  };
}
export type GroupOrientation = "rows" | "columns" | "grid";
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
/** Archive schemas and Alembic bookkeeping are optional catalog details. */
export function filterCatalog(
  graph: DatabaseGraph,
  showAuxiliary: boolean,
): DatabaseGraph {
  const tables = graph.tables
    .filter(
      (table) =>
        (table.kind !== "view" || graph.provider.capabilities.views) &&
        (table.kind !== "materialized view" ||
          graph.provider.capabilities.materializedViews) &&
        (showAuxiliary ||
          (table.schema !== "archive" &&
            !table.schema.endsWith("_archive") &&
            !/^alembic_version(?:_|$)/.test(table.name))),
    )
    .map((table) => {
      const capabilities = graph.provider.capabilities;
      if (
        (capabilities.viewDefinitions || table.definition === null) &&
        (capabilities.indexes || table.indexes.length === 0) &&
        table.constraints.every((constraint) =>
          capabilities.constraints.includes(constraint.kind),
        )
      )
        return table;
      return {
        ...table,
        definition: graph.provider.capabilities.viewDefinitions
          ? table.definition
          : null,
        indexes: graph.provider.capabilities.indexes ? table.indexes : [],
        constraints: table.constraints.filter((constraint) =>
          graph.provider.capabilities.constraints.includes(constraint.kind),
        ),
      };
    });
  const ids = new Set(tables.map((table) => table.id));
  const access = filterAccess(graph, ids, showAuxiliary);
  const objects = graph.objects.filter(
    (object) =>
      graph.provider.capabilities.objects.includes(object.kind) &&
      (!object.tableId || ids.has(object.tableId)) &&
      (showAuxiliary ||
        (object.schema !== "archive" && !object.schema.endsWith("_archive"))),
  );
  const entityIds = new Set([
    ...tables.map((table) => "relation:" + table.id),
    ...objects.map((object) => object.id),
  ]);
  const dependencies = graph.dependencies.filter(
    (edge) => entityIds.has(edge.source) && entityIds.has(edge.target),
  );
  if (
    objects.length === graph.objects.length &&
    dependencies.length === graph.dependencies.length &&
    access === graph.access &&
    tables.length === graph.tables.length &&
    tables.every((table, index) => table === graph.tables[index])
  )
    return graph;
  return {
    ...graph,
    access,
    objects,
    dependencies,
    health: {
      ...graph.health,
      relations: graph.health.relations.filter((item) => ids.has(item.tableId)),
      indexes: graph.health.indexes.filter((item) => ids.has(item.tableId)),
    },
    tables,
    foreignKeys: graph.foreignKeys.filter(
      (key) => ids.has(key.source) && ids.has(key.target),
    ),
  };
}
export function visibleTables(
  graph: DatabaseGraph,
  schema: string,
  selected: string | null,
  neighbors: boolean,
): Table[] {
  let tables = graph.tables.filter((t) => !schema || t.schema === schema);
  if (neighbors && selected) {
    const ids = new Set([selected]);
    for (const f of graph.foreignKeys) {
      if (f.source === selected) ids.add(f.target);
      if (f.target === selected) ids.add(f.source);
    }
    tables = tables.filter((t) => ids.has(t.id));
  }
  return tables;
}
const TABLE_GAP = 320;
const GROUP_GAP = 440;
const GROUP_CAPTION_SPACE = 50;
const LAYOUT_MARGIN = 35;
const TARGET_LAYOUT_ASPECT = 1.4;
export function tableHeight(table: Table): number {
  return 64 + table.columns.length * ROW_HEIGHT;
}
function packGroups(
  groups: TableGroup[],
  orientation: GroupOrientation,
  perLine: number,
) {
  const nodes: TableNode[] = [];
  let groupX = LAYOUT_MARGIN;
  let groupY = LAYOUT_MARGIN + GROUP_CAPTION_SPACE;
  let width = 0;
  let height = 0;
  for (const group of groups) {
    let x = 0,
      y = 0,
      lineExtent = 0,
      groupWidth = 0,
      groupHeight = 0;
    for (const [index, table] of group.tables.entries()) {
      if (index > 0 && index % perLine === 0) {
        if (orientation === "rows") {
          y += lineExtent + TABLE_GAP;
          x = 0;
        } else {
          x += TABLE_WIDTH + TABLE_GAP;
          y = 0;
        }
        lineExtent = 0;
      }
      const nodeHeight = tableHeight(table);
      nodes.push({
        id: table.id,
        type: "table",
        position: { x: groupX + x, y: groupY + y },
        width: TABLE_WIDTH,
        data: { table },
      });
      groupWidth = Math.max(groupWidth, x + TABLE_WIDTH);
      groupHeight = Math.max(groupHeight, y + nodeHeight);
      if (orientation === "rows") {
        x += TABLE_WIDTH + TABLE_GAP;
        lineExtent = Math.max(lineExtent, nodeHeight);
      } else y += nodeHeight + TABLE_GAP;
    }
    width = Math.max(width, groupX + groupWidth);
    height = Math.max(height, groupY + groupHeight);
    if (orientation === "rows") groupY += groupHeight + GROUP_GAP;
    else groupX += groupWidth + GROUP_GAP;
  }
  return { nodes, width, height };
}
function groupedNodes(
  tables: Table[],
  grouping: Grouping,
  orientation: GroupOrientation,
): TableNode[] {
  const groups = tableGroups(tables, grouping);
  const largest = Math.max(0, ...groups.map((group) => group.tables.length));
  let best: ReturnType<typeof packGroups> | undefined;
  let bestScore = Infinity;
  for (let perLine = 1; perLine <= largest; perLine++) {
    const candidate = packGroups(groups, orientation, perLine);
    const score = Math.abs(
      Math.log(candidate.width / candidate.height / TARGET_LAYOUT_ASPECT),
    );
    if (score < bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  const layoutKey = JSON.stringify([layoutGrouping(grouping), orientation]);
  return (best?.nodes ?? []).map((node) => ({
    ...node,
    data: { ...node.data, layoutKey },
  }));
}
export function createNodes(
  tables: Table[],
  graph: DatabaseGraph,
  grouping?: Grouping,
  orientation: GroupOrientation = "rows",
  hiddenGroups: ReadonlySet<string> = new Set(),
): TableNode[] {
  if (grouping?.enabled && orientation === "grid") {
    const packed = packCanvasGroups(
      tableGroups(tables, grouping).map((group) => ({
        key: group.key,
        label: group.label,
        hidden: hiddenGroups.has(group.key),
        items: group.tables.map((table) => ({
          id: table.id,
          width: TABLE_WIDTH,
          height: tableHeight(table),
        })),
      })),
      orientation,
    );
    return tables.map((table) => ({
      id: table.id,
      type: "table",
      position: packed.positions.get(table.id) ?? { x: 0, y: 0 },
      width: TABLE_WIDTH,
      data: {
        table,
        layoutKey: JSON.stringify([
          "compact-grid-v1",
          layoutGrouping(grouping),
          orientation,
          [...hiddenGroups].sort(),
        ]),
      },
    }));
  }
  if (grouping?.enabled)
    return reflowGroups(
      groupedNodes(tables, grouping, orientation),
      grouping,
      hiddenGroups,
      orientation,
    );
  const layout = new dagre.graphlib.Graph({ multigraph: true });
  layout.setGraph({
    rankdir: "LR",
    nodesep: 240,
    ranksep: 320,
    marginx: 35,
    marginy: 35,
  });
  layout.setDefaultEdgeLabel(() => ({}));
  for (const table of tables)
    layout.setNode(table.id, {
      width: TABLE_WIDTH,
      height: 64 + table.columns.length * ROW_HEIGHT,
    });
  const ids = new Set(tables.map((t) => t.id));
  for (const key of graph.foreignKeys)
    if (ids.has(key.source) && ids.has(key.target))
      layout.setEdge(key.source, key.target, {}, key.id);
  dagre.layout(layout);
  return tables.map((table) => {
    const node = layout.node(table.id);
    return {
      id: table.id,
      type: "table",
      position: {
        x: node.x - TABLE_WIDTH / 2,
        y: node.y - (64 + table.columns.length * ROW_HEIGHT) / 2,
      },
      data: { table },
      width: TABLE_WIDTH,
    };
  });
}
/** Reflow group bands while preserving each group's internal table arrangement. */
export function reflowGroups(
  nodes: TableNode[],
  grouping: Grouping,
  hiddenGroups: ReadonlySet<string>,
  orientation: GroupOrientation,
): TableNode[] {
  if (!grouping.enabled || nodes.length === 0) return nodes;
  const axis = orientation === "rows" ? "y" : "x";
  let cursor = Math.min(...nodes.map((node) => node.position[axis]));
  const shifts = new Map<string, number>();
  const byId = new Map(nodes.map((node) => [node.id, node]));
  for (const group of tableGroups(
    nodes.map((node) => node.data.table),
    grouping,
  )) {
    const members = group.tables.flatMap((table) => {
      const node = byId.get(table.id);
      return node ? [node] : [];
    });
    const start = Math.min(...members.map((node) => node.position[axis]));
    const extent =
      Math.max(
        ...members.map(
          (node) =>
            node.position[axis] +
            (axis === "y" ? tableHeight(node.data.table) : TABLE_WIDTH),
        ),
      ) - start;
    for (const node of members) shifts.set(node.id, cursor - start);
    cursor +=
      (hiddenGroups.has(group.key)
        ? axis === "y"
          ? 0
          : TABLE_WIDTH
        : extent) + GROUP_GAP;
  }
  return nodes.map((node) => ({
    ...node,
    position: {
      ...node.position,
      [axis]: node.position[axis] + (shifts.get(node.id) ?? 0),
    },
    data: {
      ...node.data,
      layoutKey: JSON.stringify([
        node.data.layoutKey,
        [...hiddenGroups].sort(),
      ]),
    },
  }));
}
export type Relationship = Edge<
  { foreignKey: ForeignKey; route?: Point[]; label?: RouteLabel },
  "relationship"
>;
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
  const congestion = new Map<string, number>();
  const labels: Obstacle[] = [];
  let lane = 0;
  return graph.foreignKeys
    .filter((f) => ids.has(f.source) && ids.has(f.target))
    .flatMap((f) =>
      f.sourceColumns.map((column, index) => {
        const target = f.targetColumns[index];
        if (target === undefined) throw new Error("Incomplete foreign key");
        const highlighted = f.source === selected || f.target === selected;
        const sourceNode = byId.get(f.source),
          targetNode = byId.get(f.target);
        const reverse =
          !!sourceNode &&
          !!targetNode &&
          sourceNode.position.x > targetNode.position.x;
        const sourceIndex =
          sourceNode?.data.table.columns.findIndex((c) => c.name === column) ??
          -1;
        const targetIndex =
          targetNode?.data.table.columns.findIndex((c) => c.name === target) ??
          -1;
        const sourcePort =
          sourceNode && sourceIndex >= 0
            ? routingPort(
                {
                  x:
                    sourceNode.position.x +
                    (reverse ? 0 : (sourceNode.measured?.width ?? TABLE_WIDTH)),
                  y:
                    sourceNode.position.y +
                    39 +
                    (sourceIndex + 0.5) * ROW_HEIGHT,
                },
                reverse ? "left" : "right",
                obstacles,
                lane,
              )
            : undefined;
        const targetPort =
          targetNode && targetIndex >= 0
            ? routingPort(
                {
                  x:
                    targetNode.position.x +
                    (reverse ? (targetNode.measured?.width ?? TABLE_WIDTH) : 0),
                  y:
                    targetNode.position.y +
                    39 +
                    (targetIndex + 0.5) * ROW_HEIGHT,
                },
                reverse ? "right" : "left",
                obstacles,
                lane,
              )
            : undefined;
        const route =
          sourcePort && targetPort
            ? orthogonalRoute(
                sourcePort,
                targetPort,
                obstacles,
                lane++,
                congestion,
              )
            : [];
        const labelPoints =
          sourceNode && targetNode
            ? [
                {
                  x:
                    sourceNode.position.x +
                    (reverse ? 0 : (sourceNode.measured?.width ?? TABLE_WIDTH)),
                  y:
                    sourceNode.position.y +
                    39 +
                    (sourceIndex + 0.5) * ROW_HEIGHT,
                },
                ...route,
                {
                  x:
                    targetNode.position.x +
                    (reverse ? (targetNode.measured?.width ?? TABLE_WIDTH) : 0),
                  y:
                    targetNode.position.y +
                    39 +
                    (targetIndex + 0.5) * ROW_HEIGHT,
                },
              ]
            : route;
        const label = routeLabel(labelPoints, obstacles, labels, f.name);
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
export function groupBounds(
  nodes: TableNode[],
  grouping: Grouping,
  hiddenGroups: ReadonlySet<string>,
): GroupBounds[] {
  if (!grouping.enabled) return [];
  const byId = new Map(nodes.map((node) => [node.id, node]));
  return tableGroups(
    nodes.map((node) => node.data.table),
    grouping,
  ).map((group) => {
    const members = group.tables.flatMap((table) => {
      const node = byId.get(table.id);
      return node ? [node] : [];
    });
    const bounds = paddedGroupBounds(
      members.map((node) => ({
        ...node.position,
        width: node.measured?.width ?? TABLE_WIDTH,
        height: node.measured?.height ?? tableHeight(node.data.table),
      })),
    );
    const hidden = hiddenGroups.has(group.key);
    return {
      ...bounds,
      key: group.key,
      label: group.label,
      count: members.length,
      hidden,
      ...(hidden ? { width: TABLE_WIDTH, height: GROUP_HEADER_SPACE } : {}),
    };
  });
}

/** Resolve measured group collisions without changing positions inside a group. */
export function separateCanvasGroups(
  nodes: TableNode[],
  grouping: Grouping,
  hiddenGroups: ReadonlySet<string>,
  zoom = 1,
): TableNode[] {
  const gap = Math.max(180, 16 / zoom);
  const placed: GroupBounds[] = [];
  const offsets = new Map<string, number>();
  for (const bounds of groupBounds(nodes, grouping, hiddenGroups)) {
    const caption = groupCaption(bounds.label, zoom);
    const frame = {
      ...bounds,
      y: bounds.y - caption.clearance,
      width: Math.max(bounds.width, caption.width),
      height: bounds.height + caption.clearance,
    };
    let y = frame.y;
    for (;;) {
      const collisions = placed.filter(
        (other) =>
          frame.x < other.x + other.width + gap &&
          frame.x + frame.width + gap > other.x &&
          y < other.y + other.height + gap &&
          y + frame.height + gap > other.y,
      );
      if (!collisions.length) break;
      y =
        Math.ceil(
          Math.max(...collisions.map((other) => other.y + other.height + gap)),
        ) + 1;
    }
    placed.push({ ...frame, y });
    if (y - frame.y > 0.5) offsets.set(frame.key, y - frame.y);
  }
  if (!offsets.size) return nodes;
  const shifts = new Map<string, number>();
  for (const group of tableGroups(
    nodes.map((node) => node.data.table),
    grouping,
  )) {
    const offset = offsets.get(group.key);
    if (offset !== undefined)
      for (const table of group.tables) shifts.set(table.id, offset);
  }
  return nodes.map((node) => {
    const offset = shifts.get(node.id);
    return offset === undefined
      ? node
      : {
          ...node,
          position: { x: node.position.x, y: node.position.y + offset },
        };
  });
}
