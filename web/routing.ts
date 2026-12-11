import { getEdgeLabelSize } from "@signalsafe/tree-spec-editor-core";
export interface Point {
  x: number;
  y: number;
}
export interface Obstacle {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface RouteLabel extends Point {
  anchor?: Point;
  width: number;
  height: number;
}
const CLEARANCE = 10;
const TURN_COST = 24;
const MIN_ROUTING_OFFSET = 40;
const LANE_SPACING = 16;
const CONGESTION_CELL = 12;
const ROUTING_LANES = 13;
export function routeOffset(lane: number): number {
  return MIN_ROUTING_OFFSET + (lane % ROUTING_LANES) * LANE_SPACING;
}
export function crossesObstacle(
  a: Point,
  b: Point,
  box: Obstacle,
  clearance = 0,
): boolean {
  const left = box.x - clearance,
    right = box.x + box.width + clearance,
    top = box.y - clearance,
    bottom = box.y + box.height + clearance;
  if (a.y === b.y)
    return (
      a.y > top &&
      a.y < bottom &&
      Math.max(a.x, b.x) > left &&
      Math.min(a.x, b.x) < right
    );
  if (a.x === b.x)
    return (
      a.x > left &&
      a.x < right &&
      Math.max(a.y, b.y) > top &&
      Math.min(a.y, b.y) < bottom
    );
  return true;
}
interface QueueItem {
  state: number;
  cost: number;
  estimate: number;
}
class MinHeap {
  private items: QueueItem[] = [];
  push(item: QueueItem) {
    this.items.push(item);
    let index = this.items.length - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      const previous = this.items[parent];
      if (!previous || previous.estimate <= item.estimate) break;
      this.items[index] = previous;
      index = parent;
    }
    this.items[index] = item;
  }
  pop(): QueueItem | undefined {
    const first = this.items[0],
      last = this.items.pop();
    if (!last || !this.items.length) return first;
    let index = 0;
    while (true) {
      const left = index * 2 + 1,
        right = left + 1;
      let child = left;
      const l = this.items[left],
        r = this.items[right];
      if (!l) break;
      if (r && r.estimate < l.estimate) child = right;
      const next = this.items[child];
      if (!next || next.estimate >= last.estimate) break;
      this.items[index] = next;
      index = child;
    }
    this.items[index] = last;
    return first;
  }
}
/** Sample the entire segment so congestion survives different per-edge routing grids. */
function segmentCells(a: Point, b: Point): string[] {
  const horizontal = a.y === b.y;
  const fixed = Math.floor((horizontal ? a.y : a.x) / CONGESTION_CELL);
  const start = Math.floor(
    Math.min(horizontal ? a.x : a.y, horizontal ? b.x : b.y) / CONGESTION_CELL,
  );
  const end = Math.floor(
    Math.max(horizontal ? a.x : a.y, horizontal ? b.x : b.y) / CONGESTION_CELL,
  );
  return Array.from(
    { length: end - start + 1 },
    (_, index) => `${horizontal ? "h" : "v"}:${fixed}:${start + index}`,
  );
}
/** Orthogonal A* routing around inflated card bounds. Congestion discourages shared lanes. */
export function orthogonalRoute(
  start: Point,
  end: Point,
  obstacles: Obstacle[],
  lane: number,
  congestion: Map<string, number> = new Map(),
): Point[] {
  const offset = routeOffset(lane);
  const xs = [
    ...new Set([
      start.x,
      end.x,
      ...obstacles.flatMap((b) => [b.x - offset, b.x + b.width + offset]),
    ]),
  ].sort((a, b) => a - b);
  const ys = [
    ...new Set([
      start.y,
      end.y,
      ...obstacles.flatMap((b) => [b.y - offset, b.y + b.height + offset]),
    ]),
  ].sort((a, b) => a - b);
  const columns = xs.length;
  const startCell = ys.indexOf(start.y) * columns + xs.indexOf(start.x),
    endCell = ys.indexOf(end.y) * columns + xs.indexOf(end.x);
  const point = (cell: number): Point => ({
    x: xs[cell % columns] ?? 0,
    y: ys[Math.floor(cell / columns)] ?? 0,
  });
  const queue = new MinHeap();
  const distances = new Map<number, number>();
  const parents = new Map<number, number>();
  const initial = startCell * 2;
  distances.set(initial, 0);
  queue.push({
    state: initial,
    cost: 0,
    estimate: Math.abs(start.x - end.x) + Math.abs(start.y - end.y),
  });
  const segmentCosts = new Map<string, number>();
  let final: number | undefined;
  while (true) {
    const entry = queue.pop();
    if (!entry) break;
    if (entry.cost !== distances.get(entry.state)) continue;
    const cell = Math.floor(entry.state / 2),
      axis = entry.state % 2,
      a = point(cell);
    if (cell === endCell) {
      final = entry.state;
      break;
    }
    const ix = cell % columns,
      iy = Math.floor(cell / columns);
    const neighbors = [
      ...(ix > 0 ? [cell - 1] : []),
      ...(ix + 1 < columns ? [cell + 1] : []),
      ...(iy > 0 ? [cell - columns] : []),
      ...(iy + 1 < ys.length ? [cell + columns] : []),
    ];
    for (const next of neighbors) {
      const b = point(next);
      if (obstacles.some((box) => crossesObstacle(a, b, box, CLEARANCE)))
        continue;
      const direction = a.y === b.y ? 0 : 1;
      const state = next * 2 + direction;
      const segmentKey = cell < next ? `${cell}:${next}` : `${next}:${cell}`;
      let sharedCost = segmentCosts.get(segmentKey);
      if (sharedCost === undefined) {
        sharedCost = segmentCells(a, b).reduce(
          (sum, key) => sum + (congestion.get(key) ?? 0) * CONGESTION_CELL * 8,
          0,
        );
        segmentCosts.set(segmentKey, sharedCost);
      }
      const cost =
        entry.cost +
        Math.abs(a.x - b.x) +
        Math.abs(a.y - b.y) +
        (axis === direction ? 0 : TURN_COST) +
        sharedCost;
      if (cost >= (distances.get(state) ?? Infinity)) continue;
      distances.set(state, cost);
      parents.set(state, entry.state);
      queue.push({
        state,
        cost,
        estimate: cost + Math.abs(b.x - end.x) + Math.abs(b.y - end.y),
      });
    }
  }
  if (final === undefined) return [];
  const points: Point[] = [];
  let state: number | undefined = final;
  while (state !== undefined) {
    points.push(point(Math.floor(state / 2)));
    state = parents.get(state);
  }
  points.reverse();
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1],
      b = points[index];
    if (!a || !b) continue;
    for (const key of segmentCells(a, b))
      congestion.set(key, (congestion.get(key) ?? 0) + 1);
  }
  return points.filter((p, index) => {
    const a = points[index - 1],
      b = points[index + 1];
    return (
      !a ||
      !b ||
      !((a.x === p.x && p.x === b.x) || (a.y === p.y && p.y === b.y))
    );
  });
}
export function routeLabel(
  points: Point[],
  obstacles: Obstacle[],
  occupied: Obstacle[],
  text = "Relationship",
): RouteLabel | undefined {
  points = points.filter((point, index) => {
    const before = points[index - 1],
      after = points[index + 1];
    return (
      !before ||
      !after ||
      !(
        (before.x === point.x && point.x === after.x) ||
        (before.y === point.y && point.y === after.y)
      )
    );
  });
  const segments = points
    .slice(1)
    .flatMap((b, index) => {
      const a = points[index];
      return a
        ? [{ a, b, length: Math.abs(a.x - b.x) + Math.abs(a.y - b.y) }]
        : [];
    })
    .sort((a, b) => b.length - a.length);
  const shared = getEdgeLabelSize(undefined, text);
  // Narrow channels use the shared estimate scaled conservatively for extra wrapping.
  for (const width of [shared.width, 120, 96]) {
    const height = Math.ceil((shared.height * shared.width) / width);
    for (const { a, b, length } of segments) {
      if (length < 1) continue;
      const vertical = a.x === b.x;
      const positions = [0.5, 0.3, 0.7].map((fraction) => ({
        x: a.x + (b.x - a.x) * fraction,
        y: a.y + (b.y - a.y) * fraction,
      }));
      for (const box of [...obstacles, ...occupied]) {
        const bounds = vertical
          ? [box.y - height / 2 - 10, box.y + box.height + height / 2 + 10]
          : [box.x - width / 2 - 10, box.x + box.width + width / 2 + 10];
        for (const value of bounds)
          if (
            value > Math.min(vertical ? a.y : a.x, vertical ? b.y : b.x) &&
            value < Math.max(vertical ? a.y : a.x, vertical ? b.y : b.x)
          )
            positions.push(
              vertical ? { x: a.x, y: value } : { x: value, y: a.y },
            );
      }
      for (const { x, y } of positions) {
        const box = { x: x - width / 2, y: y - height / 2, width, height };
        if (
          [...obstacles, ...occupied].some(
            (other) =>
              box.x < other.x + other.width + 6 &&
              box.x + box.width > other.x - 6 &&
              box.y < other.y + other.height + 6 &&
              box.y + box.height > other.y - 6,
          )
        )
          continue;
        occupied.push(box);
        return { x, y, width, height };
      }
    }
  }
  // Keep crowded relationship names visible in a free callout beside their segment.
  for (const width of [shared.width, 120, 96]) {
    const height = Math.ceil((shared.height * shared.width) / width);
    for (let step = 1; step <= 8; step++) {
      for (const { a, b } of segments) {
        const vertical = a.x === b.x;
        const anchor = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        for (const sign of [-1, 1]) {
          const x = anchor.x + (vertical ? sign * (width + 12) * step : 0);
          const y = anchor.y + (vertical ? 0 : sign * (height + 12) * step);
          const box = { x: x - width / 2, y: y - height / 2, width, height };
          if (
            [...obstacles, ...occupied].some(
              (other) =>
                box.x < other.x + other.width + 6 &&
                box.x + box.width > other.x - 6 &&
                box.y < other.y + other.height + 6 &&
                box.y + box.height > other.y - 6,
            )
          )
            continue;
          if (
            obstacles.some((other) =>
              crossesObstacle(anchor, { x, y }, other, 6),
            )
          )
            continue;
          occupied.push(box);
          return { x, y, width, height, anchor };
        }
      }
    }
  }
  return undefined;
}

/** Keep an exit lane in the available gutter, outside neighboring cards. */
export function routingPort(
  point: Point,
  side: "left" | "right",
  obstacles: Obstacle[],
  lane: number,
): Point {
  const gaps = obstacles
    .filter(
      (box) =>
        point.y > box.y - CLEARANCE && point.y < box.y + box.height + CLEARANCE,
    )
    .flatMap((box) =>
      side === "right" && box.x > point.x
        ? [box.x - point.x]
        : side === "left" && box.x + box.width < point.x
          ? [point.x - box.x - box.width]
          : [],
    );
  const available = Math.min(Infinity, ...gaps) / 3;
  const offset = Math.max(
    CLEARANCE + 1,
    Math.min(routeOffset(lane), available),
  );
  return { x: point.x + (side === "right" ? offset : -offset), y: point.y };
}
