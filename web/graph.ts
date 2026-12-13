import type { Point } from "./routing.js";
import type { TableNode } from "./relationCanvasTypes.js";
import type { GroupBounds, GroupOrientation } from "./canvasTypes.js";
import { TABLE_WIDTH, ROW_HEIGHT, tableHeight } from "./tableGeometry.js";
import {
  groupCaption,
  paddedGroupBounds,
  GROUP_HEADER_SPACE,
} from "./canvasGroupGeometry.js";
import { compareGraphKeys } from "./graphOrdering.js";
import { packCanvasGroups } from "./canvasPacking.js";
import { namedGroups, tableGroups } from "./grouping.js";
import type { Grouping, TableGroup } from "./grouping.js";
import dagre from "@dagrejs/dagre";
import type { DatabaseGraph } from "../shared/contracts/graph.js";
import type { Table } from "../shared/contracts/catalog.js";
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
const TABLE_GAP = 320;
const GROUP_GAP = 440;
const GROUP_CAPTION_SPACE = 50;
const LAYOUT_MARGIN = 35;
const TARGET_LAYOUT_ASPECT = 1.4;
function packTableGroup(
  group: TableGroup,
  orientation: GroupOrientation,
  perLine: number,
  origin: Point,
) {
  const nodes: TableNode[] = [];
  let x = 0,
    y = 0,
    lineExtent = 0,
    width = 0,
    height = 0;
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
      position: { x: origin.x + x, y: origin.y + y },
      width: TABLE_WIDTH,
      data: { table },
    });
    width = Math.max(width, x + TABLE_WIDTH);
    height = Math.max(height, y + nodeHeight);
    if (orientation === "rows") {
      x += TABLE_WIDTH + TABLE_GAP;
      lineExtent = Math.max(lineExtent, nodeHeight);
    } else y += nodeHeight + TABLE_GAP;
  }
  return { nodes, width, height };
}
function packGroups(
  groups: TableGroup[],
  orientation: GroupOrientation,
  perLine: number,
) {
  const nodes: TableNode[] = [];
  let x = LAYOUT_MARGIN,
    y = LAYOUT_MARGIN + GROUP_CAPTION_SPACE,
    width = 0,
    height = 0;
  for (const group of groups) {
    const packed = packTableGroup(group, orientation, perLine, { x, y });
    nodes.push(...packed.nodes);
    width = Math.max(width, x + packed.width);
    height = Math.max(height, y + packed.height);
    if (orientation === "rows") y += packed.height + GROUP_GAP;
    else x += packed.width + GROUP_GAP;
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
      position: { x: 0, y: 0, ...packed.positions.get(table.id) },
      width: TABLE_WIDTH,
      data: {
        table,
        layoutKey: JSON.stringify([
          "compact-grid-v1",
          layoutGrouping(grouping),
          orientation,
          [...hiddenGroups].sort(compareGraphKeys),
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
  const result = nodes.map((node) => ({
    ...node,
    position: { ...node.position },
    data: {
      ...node.data,
      layoutKey: JSON.stringify([
        node.data.layoutKey,
        [...hiddenGroups].sort(compareGraphKeys),
      ]),
    },
  }));
  for (const group of namedGroups(
    result,
    grouping,
    (node) => node.data.table.name,
    "Tables",
  )) {
    const members = group.items;
    const start = Math.min(...members.map((node) => node.position[axis]));
    const extent =
      Math.max(
        ...members.map(
          (node) =>
            node.position[axis] +
            (axis === "y" ? tableHeight(node.data.table) : TABLE_WIDTH),
        ),
      ) - start;
    for (const node of members) node.position[axis] += cursor - start;
    const collapsedExtent = axis === "y" ? 0 : TABLE_WIDTH;
    cursor +=
      (hiddenGroups.has(group.key) ? collapsedExtent : extent) + GROUP_GAP;
  }
  return result;
}
export function groupBounds(
  nodes: TableNode[],
  grouping: Grouping,
  hiddenGroups: ReadonlySet<string>,
): GroupBounds[] {
  if (!grouping.enabled) return [];
  return namedGroups(
    nodes,
    grouping,
    (node) => node.data.table.name,
    "Tables",
  ).map((group) => {
    const members = group.items;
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
