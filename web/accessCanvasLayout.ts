import { paddedGroupBounds } from "./canvasGroupGeometry.js";
import type { DatabaseGraph } from "../shared/contracts/graph.js";
import type { AccessModel, AccessNode } from "./accessCanvasTypes.js";
import { ACCESS_WIDTH } from "./accessCanvasTypes.js";
import { ACCESS_HEIGHT } from "./accessCanvasTypes.js";
import { displayTableName, tableGroups } from "./grouping.js";
import type { Grouping } from "./grouping.js";
import type { GroupOrientation, GroupBounds } from "./canvasTypes.js";
import { packCanvasGroups } from "./canvasPacking.js";
export function layoutAccessCanvas(
  model: AccessModel,
  graph: DatabaseGraph,
  grouping: Grouping,
  orientation: GroupOrientation,
  hiddenGroups: ReadonlySet<string>,
) {
  const byTable = new Map(
    tableGroups(graph.tables, grouping).flatMap((group) =>
      group.tables.map((table) => [table.id, group] as const),
    ),
  );
  const buckets = new Map<
    string,
    { key: string; label: string; nodes: AccessNode[] }
  >();
  const nodes = model.nodes.map((node) => {
    const selection = node.data.selection;
    const object =
      selection.kind === "permission"
        ? graph.access.objects.find(
            (object) => object.id === selection.objectId,
          )
        : undefined;
    const table = object?.tableId
      ? graph.tables.find((table) => table.id === object.tableId)
      : undefined;
    const group = table ? byTable.get(table.id) : undefined;
    const key = group?.key ?? (object ? "access:scope" : "access:principals");
    const label =
      group?.label ??
      (object ? "Database and schema permissions" : "Users and roles");
    const bucket = buckets.get(key) ?? { key, label, nodes: [] };
    const display =
      table && grouping.enabled && object?.name.startsWith(table.name)
        ? displayTableName(table, grouping) +
          object.name.slice(table.name.length)
        : node.data.label;
    const item = {
      ...node,
      data: {
        ...node.data,
        label: display,
        fullLabel: node.data.label,
        groupKey: key,
      },
      hidden: hiddenGroups.has(key),
    };
    bucket.nodes.push(item);
    buckets.set(key, bucket);
    return item;
  });
  const ordered = [...buckets.values()].sort((a, b) => {
    const rank = (key: string) => {
      if (key === "access:principals") return 0;
      return key === "access:scope" ? 1 : 2;
    };
    return rank(a.key) - rank(b.key) || a.label.localeCompare(b.label);
  });
  const packed = packCanvasGroups(
    ordered.map((group) => ({
      key: group.key,
      label: group.label,
      hidden: hiddenGroups.has(group.key),
      items: group.nodes.map((node) => ({
        id: node.id,
        width: ACCESS_WIDTH,
        height: ACCESS_HEIGHT,
      })),
    })),
    orientation,
  );
  const visible = new Set(
    nodes.filter((node) => !node.hidden).map((node) => node.id),
  );
  return {
    nodes: nodes.map((node) => ({
      ...node,
      position: { ...node.position, ...packed.positions.get(node.id) },
    })),
    edges: model.edges.filter(
      (edge) => visible.has(edge.source) && visible.has(edge.target),
    ),
    groups: grouping.enabled ? packed.groups : [],
  };
}

export function accessGroupBounds(groups: GroupBounds[], nodes: AccessNode[]) {
  return groups.map((group) => {
    if (group.hidden) return group;
    const members = nodes.filter(
      (node) => node.data.groupKey === group.key && !node.hidden,
    );
    if (!members.length) return group;
    return {
      ...group,
      ...paddedGroupBounds(
        members.map((node) => ({
          ...node.position,
          width: ACCESS_WIDTH,
          height: ACCESS_HEIGHT,
        })),
      ),
    };
  });
}

/** Trace incoming grant and membership edges for a focused permission group. */
export function accessGroupEdges(
  nodes: AccessNode[],
  edges: AccessModel["edges"],
  key: string | null,
) {
  if (!key || key === "access:principals") return edges;
  const ids = new Set(
    nodes.filter((node) => node.data.groupKey === key).map((node) => node.id),
  );
  const included = new Set<string>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const edge of edges)
      if (ids.has(edge.target) && !included.has(edge.id)) {
        included.add(edge.id);
        if (!ids.has(edge.source)) {
          ids.add(edge.source);
          changed = true;
        }
      }
  }
  return edges.filter((edge) => included.has(edge.id));
}
