import {
  GROUP_PADDING as PADDING,
  GROUP_HEADER_SPACE as HEADER,
} from "./canvasGroupGeometry.js";
import type { GroupBounds, GroupOrientation } from "./canvasTypes.js";
export interface CanvasPackGroup {
  key: string;
  label: string;
  items: { id: string; width: number; height: number }[];
  hidden: boolean;
}
const ITEM_GAP = 150,
  GROUP_GAP = 180,
  MAX_COLUMNS = 8;
/** Compact shelf packing keeps groups rectangular and reserves routing gutters. */
export function packCanvasGroups(
  input: CanvasPackGroup[],
  orientation: GroupOrientation = "grid",
) {
  const groups = input.map((group) => {
    const average =
        group.items.reduce((sum, item) => sum + item.height, 0) /
        Math.max(1, group.items.length),
      width = group.items[0]?.width ?? 300;
    const columns = Math.min(
      MAX_COLUMNS,
      Math.max(
        1,
        Math.ceil(Math.sqrt(((group.items.length * average) / width) * 1.4)),
      ),
    );
    let right = 0,
      bottom = 0;
    const heights = Array.from({ length: columns }, () => 0);
    const columnWidth = Math.max(
      width,
      ...group.items.map((item) => item.width),
    );
    const positions = new Map<string, { x: number; y: number }>();
    for (const item of group.items) {
      const minimum = Math.min(...heights),
        column = heights.indexOf(minimum),
        x = column * (columnWidth + ITEM_GAP),
        y = minimum;
      positions.set(item.id, { x: PADDING + x, y: HEADER + y });
      right = Math.max(right, x + item.width);
      bottom = Math.max(bottom, y + item.height);
      heights[column] = y + item.height + ITEM_GAP;
    }
    return {
      ...group,
      positions,
      width: group.hidden ? width : right + PADDING * 2,
      height: group.hidden ? HEADER : bottom + HEADER + PADDING,
    };
  });
  const area = groups.reduce(
    (sum, group) =>
      sum + (group.width + GROUP_GAP) * (group.height + GROUP_GAP),
    0,
  );
  const targetWidth = Math.max(
    0,
    ...groups.map((group) => group.width),
    Math.sqrt(area * 1.4),
  );
  let x = 35,
    y = 85,
    rowHeight = 0;
  const positions = new Map<string, { x: number; y: number }>(),
    frames: GroupBounds[] = [];
  for (const group of groups) {
    if (orientation === "grid" && x > 35 && x + group.width > targetWidth) {
      x = 35;
      y += rowHeight + GROUP_GAP;
      rowHeight = 0;
    }
    frames.push({
      key: group.key,
      label: group.label,
      count: group.items.length,
      x,
      y,
      width: group.width,
      height: group.height,
      hidden: group.hidden,
    });
    for (const [id, point] of group.positions)
      positions.set(id, {
        x: x + (group.hidden ? PADDING : point.x),
        y: y + (group.hidden ? HEADER : point.y),
      });
    rowHeight = Math.max(rowHeight, group.height);
    if (orientation === "rows") {
      y += group.height + GROUP_GAP;
      x = 35;
    } else x += group.width + GROUP_GAP;
  }
  return { positions, groups: frames };
}

export function canvasBounds(
  boxes: { x: number; y: number; width: number; height: number }[],
) {
  if (!boxes.length) return undefined;
  const x = Math.min(...boxes.map((box) => box.x)),
    y = Math.min(...boxes.map((box) => box.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - x,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - y,
  };
}
