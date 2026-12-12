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
interface RoutingGrid {
  columns: number;
  rows: number;
  startCell: number;
  endCell: number;
  point: (cell: number) => Point;
}
interface RoutingSearch {
  queue: MinHeap;
  distances: Map<number, number>;
  parents: Map<number, number>;
  segmentCosts: Map<string, number>;
  congestion: Map<string, number>;
}
function routingGrid(
  start: Point,
  end: Point,
  obstacles: Obstacle[],
  lane: number,
): RoutingGrid {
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
  return {
    columns,
    rows: ys.length,
    startCell: ys.indexOf(start.y) * columns + xs.indexOf(start.x),
    endCell: ys.indexOf(end.y) * columns + xs.indexOf(end.x),
    point: (cell) => ({
      x: xs[cell % columns] ?? 0,
      y: ys[Math.floor(cell / columns)] ?? 0,
    }),
  };
}
function adjacentCells(cell: number, grid: RoutingGrid): number[] {
  const ix = cell % grid.columns,
    iy = Math.floor(cell / grid.columns);
  return [
    ...(ix > 0 ? [cell - 1] : []),
    ...(ix + 1 < grid.columns ? [cell + 1] : []),
    ...(iy > 0 ? [cell - grid.columns] : []),
    ...(iy + 1 < grid.rows ? [cell + grid.columns] : []),
  ];
}
function sharedSegmentCost(
  cell: number,
  next: number,
  a: Point,
  b: Point,
  search: RoutingSearch,
): number {
  const key = cell < next ? `${cell}:${next}` : `${next}:${cell}`;
  const cached = search.segmentCosts.get(key);
  if (cached !== undefined) return cached;
  const cost = segmentCells(a, b).reduce(
    (sum, key) => sum + (search.congestion.get(key) ?? 0) * CONGESTION_CELL * 8,
    0,
  );
  search.segmentCosts.set(key, cost);
  return cost;
}
function visitNeighbors(
  entry: QueueItem,
  grid: RoutingGrid,
  obstacles: Obstacle[],
  search: RoutingSearch,
) {
  const cell = Math.floor(entry.state / 2),
    axis = entry.state % 2,
    a = grid.point(cell),
    end = grid.point(grid.endCell);
  for (const next of adjacentCells(cell, grid)) {
    const b = grid.point(next);
    if (obstacles.some((box) => crossesObstacle(a, b, box, CLEARANCE)))
      continue;
    const direction = a.y === b.y ? 0 : 1;
    const state = next * 2 + direction;
    const cost =
      entry.cost +
      Math.abs(a.x - b.x) +
      Math.abs(a.y - b.y) +
      (axis === direction ? 0 : TURN_COST) +
      sharedSegmentCost(cell, next, a, b, search);
    if (cost >= (search.distances.get(state) ?? Infinity)) continue;
    search.distances.set(state, cost);
    search.parents.set(state, entry.state);
    search.queue.push({
      state,
      cost,
      estimate: cost + Math.abs(b.x - end.x) + Math.abs(b.y - end.y),
    });
  }
}
function traceRoute(
  final: number,
  parents: Map<number, number>,
  point: RoutingGrid["point"],
): Point[] {
  const points: Point[] = [];
  let state: number | undefined = final;
  while (state !== undefined) {
    points.push(point(Math.floor(state / 2)));
    state = parents.get(state);
  }
  return points.reverse();
}
function recordCongestion(points: Point[], congestion: Map<string, number>) {
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1],
      b = points[index];
    if (!a || !b) continue;
    for (const key of segmentCells(a, b))
      congestion.set(key, (congestion.get(key) ?? 0) + 1);
  }
}
function simplifyRoute(points: Point[]): Point[] {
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
/** Orthogonal A* routing around inflated card bounds. Congestion discourages shared lanes. */
export function orthogonalRoute(
  start: Point,
  end: Point,
  obstacles: Obstacle[],
  lane: number,
  congestion: Map<string, number> = new Map(),
): Point[] {
  const grid = routingGrid(start, end, obstacles, lane);
  const initial = grid.startCell * 2;
  const search: RoutingSearch = {
    queue: new MinHeap(),
    distances: new Map([[initial, 0]]),
    parents: new Map(),
    segmentCosts: new Map(),
    congestion,
  };
  search.queue.push({
    state: initial,
    cost: 0,
    estimate: Math.abs(start.x - end.x) + Math.abs(start.y - end.y),
  });
  let final: number | undefined;
  while (true) {
    const entry = search.queue.pop();
    if (!entry) break;
    if (entry.cost !== search.distances.get(entry.state)) continue;
    if (Math.floor(entry.state / 2) === grid.endCell) {
      final = entry.state;
      break;
    }
    visitNeighbors(entry, grid, obstacles, search);
  }
  if (final === undefined) return [];
  const points = traceRoute(final, search.parents, grid.point);
  recordCongestion(points, congestion);
  return simplifyRoute(points);
}
interface RouteSegment {
  a: Point;
  b: Point;
  length: number;
}
function routeSegments(points: Point[]): RouteSegment[] {
  const segments: RouteSegment[] = [];
  let previous: Point | undefined;
  for (const b of simplifyRoute(points)) {
    if (previous) {
      const a = previous;
      segments.push({
        a,
        b,
        length: Math.abs(a.x - b.x) + Math.abs(a.y - b.y),
      });
    }
    previous = b;
  }
  return segments.sort((a, b) => b.length - a.length);
}
function labelBox({ x, y }: Point, width: number, height: number): Obstacle {
  return { x: x - width / 2, y: y - height / 2, width, height };
}
function overlapsLabel(box: Obstacle, blocked: Obstacle[]): boolean {
  return blocked.some(
    (other) =>
      box.x < other.x + other.width + 6 &&
      box.x + box.width > other.x - 6 &&
      box.y < other.y + other.height + 6 &&
      box.y + box.height > other.y - 6,
  );
}
function axisBoundaries(
  box: Obstacle,
  vertical: boolean,
  width: number,
  height: number,
): number[] {
  return vertical
    ? [box.y - height / 2 - 10, box.y + box.height + height / 2 + 10]
    : [box.x - width / 2 - 10, box.x + box.width + width / 2 + 10];
}
function axisPosition(a: Point, vertical: boolean, value: number): Point {
  return vertical ? { x: a.x, y: value } : { x: value, y: a.y };
}
function segmentPositions(
  { a, b }: RouteSegment,
  width: number,
  height: number,
  blocked: Obstacle[],
): Point[] {
  const vertical = a.x === b.x;
  const start = vertical ? a.y : a.x,
    end = vertical ? b.y : b.x;
  const positions = [0.5, 0.3, 0.7].map((fraction) => ({
    x: a.x + (b.x - a.x) * fraction,
    y: a.y + (b.y - a.y) * fraction,
  }));
  for (const box of blocked)
    for (const value of axisBoundaries(box, vertical, width, height))
      if (value > Math.min(start, end) && value < Math.max(start, end))
        positions.push(axisPosition(a, vertical, value));
  return positions;
}
function directLabel(
  segments: RouteSegment[],
  width: number,
  height: number,
  obstacles: Obstacle[],
  occupied: Obstacle[],
): RouteLabel | undefined {
  const blocked = [...obstacles, ...occupied];
  for (const segment of segments) {
    if (segment.length < 1) continue;
    for (const point of segmentPositions(segment, width, height, blocked)) {
      const box = labelBox(point, width, height);
      if (overlapsLabel(box, blocked)) continue;
      occupied.push(box);
      return { ...point, width, height };
    }
  }
  return undefined;
}
function calloutPosition(
  anchor: Point,
  vertical: boolean,
  width: number,
  height: number,
  step: number,
  sign: number,
): Point {
  return {
    x: anchor.x + (vertical ? sign * (width + 12) * step : 0),
    y: anchor.y + (vertical ? 0 : sign * (height + 12) * step),
  };
}
function calloutLabel(
  segments: RouteSegment[],
  width: number,
  height: number,
  obstacles: Obstacle[],
  occupied: Obstacle[],
): RouteLabel | undefined {
  const blocked = [...obstacles, ...occupied];
  for (let step = 1; step <= 8; step++)
    for (const { a, b } of segments) {
      const anchor = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      for (const sign of [-1, 1]) {
        const point = calloutPosition(
          anchor,
          a.x === b.x,
          width,
          height,
          step,
          sign,
        );
        const box = labelBox(point, width, height);
        if (overlapsLabel(box, blocked)) continue;
        if (obstacles.some((other) => crossesObstacle(anchor, point, other, 6)))
          continue;
        occupied.push(box);
        return { ...point, width, height, anchor };
      }
    }
  return undefined;
}
export function routeLabel(
  points: Point[],
  obstacles: Obstacle[],
  occupied: Obstacle[],
  text = "Relationship",
): RouteLabel | undefined {
  const segments = routeSegments(points);
  const shared = getEdgeLabelSize(undefined, text);
  const widths = [shared.width, 120, 96];
  // Narrow channels use the shared estimate scaled conservatively for extra wrapping.
  for (const width of widths) {
    const label = directLabel(
      segments,
      width,
      Math.ceil((shared.height * shared.width) / width),
      obstacles,
      occupied,
    );
    if (label) return label;
  }
  // Keep crowded relationship names visible in a free callout beside their segment.
  for (const width of widths) {
    const label = calloutLabel(
      segments,
      width,
      Math.ceil((shared.height * shared.width) / width),
      obstacles,
      occupied,
    );
    if (label) return label;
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
    .flatMap((box) => {
      if (side === "right" && box.x > point.x) return [box.x - point.x];
      if (side === "left" && box.x + box.width < point.x)
        return [point.x - box.x - box.width];
      return [];
    });
  const available = Math.min(Infinity, ...gaps) / 3;
  const offset = Math.max(
    CLEARANCE + 1,
    Math.min(routeOffset(lane), available),
  );
  return { x: point.x + (side === "right" ? offset : -offset), y: point.y };
}
