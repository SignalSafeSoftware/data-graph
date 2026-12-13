import type { TableNode, Relationship } from "../relationCanvasTypes.js";
import type { GroupBounds } from "../canvasTypes.js";
import { TABLE_WIDTH, tableHeight, columnEndpoint } from "../tableGeometry.js";
export interface DiagramScene {
  title: string;
  nodes: TableNode[];
  edges: Relationship[];
  groups: GroupBounds[];
}
export function edgePoints(scene: DiagramScene, edge: Relationship) {
  const source = scene.nodes.find((node) => node.id === edge.source),
    target = scene.nodes.find((node) => node.id === edge.target);
  const route = edge.data?.route ?? [];
  const first = route[0],
    last = route.at(-1);
  if (!source || !target || !first || !last) return route;
  const column = (handle: string | null | undefined) =>
    decodeURIComponent((handle ?? "").split(":")[1] ?? "");
  const sourceIndex = source.data.table.columns.findIndex(
    (item) => item.name === column(edge.sourceHandle),
  );
  const targetIndex = target.data.table.columns.findIndex(
    (item) => item.name === column(edge.targetHandle),
  );
  const sourcePoint = columnEndpoint(
    source.position,
    Math.max(0, sourceIndex),
    edge.sourceHandle?.endsWith(":left") ? "left" : "right",
  );
  const targetPoint = columnEndpoint(
    target.position,
    Math.max(0, targetIndex),
    edge.targetHandle?.endsWith(":right") ? "right" : "left",
  );
  const { x: sx, y: sy } = sourcePoint;
  const { x: tx, y: ty } = targetPoint;
  return [
    { x: sx, y: sy },
    { x: first.x, y: sy },
    ...route,
    { x: last.x, y: ty },
    { x: tx, y: ty },
  ];
}
export function labelLines(text: string, width: number) {
  const length = Math.max(10, Math.floor(width / 5));
  const lines: string[] = [];
  for (let index = 0; index < text.length; index += length)
    lines.push(text.slice(index, index + length));
  return lines;
}
export function sceneBounds(scene: DiagramScene) {
  const boxes = [
    ...scene.nodes
      .filter((node) => !node.hidden)
      .map((node) => ({
        x: node.position.x,
        y: node.position.y,
        width: TABLE_WIDTH,
        height: tableHeight(node.data.table),
      })),
    ...scene.groups,
    ...scene.edges.flatMap((edge) =>
      edge.data?.label
        ? [
            {
              x: edge.data.label.x - edge.data.label.width / 2,
              y: edge.data.label.y - edge.data.label.height / 2,
              width: edge.data.label.width,
              height: edge.data.label.height,
            },
          ]
        : [],
    ),
  ];
  const points = scene.edges.flatMap((edge) => edgePoints(scene, edge));
  if (!boxes.length && !points.length)
    return { x: 0, y: 0, width: 600, height: 300 };
  const xs = [...boxes.map((box) => box.x), ...points.map((point) => point.x)],
    ys = [...boxes.map((box) => box.y), ...points.map((point) => point.y)];
  const x = Math.min(...xs) - 35,
    y = Math.min(...ys) - 35;
  return {
    x,
    y,
    width:
      Math.max(
        ...boxes.map((box) => box.x + box.width),
        ...points.map((point) => point.x),
      ) -
      x +
      35,
    height:
      Math.max(
        ...boxes.map((box) => box.y + box.height),
        ...points.map((point) => point.y),
      ) -
      y +
      35,
  };
}
