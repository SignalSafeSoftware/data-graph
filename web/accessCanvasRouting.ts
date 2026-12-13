import type { AccessNode, AccessEdge } from "./accessCanvasTypes.js";
import { ACCESS_WIDTH, ACCESS_HEIGHT } from "./accessCanvasTypes.js";
import type { Obstacle } from "./routing.js";
import { orthogonalRoute, routeLabel, routingPort } from "./routing.js";
export function routeAccessEdges(
  nodes: AccessNode[],
  edges: AccessEdge[],
): AccessEdge[] {
  const visibleNodes = nodes.filter((node) => !node.hidden);
  const byId = new Map(visibleNodes.map((node) => [node.id, node]));
  const obstacles: Obstacle[] = visibleNodes.map((node) => ({
    x: node.position.x,
    y: node.position.y,
    width: ACCESS_WIDTH,
    height: ACCESS_HEIGHT,
  }));
  const labels: Obstacle[] = [],
    congestion = new Map<string, number>();
  return edges.map((edge, index) => {
    const source = byId.get(edge.source),
      target = byId.get(edge.target);
    if (!source || !target || !edge.data) return edge;
    const start = {
        x: source.position.x + ACCESS_WIDTH,
        y: source.position.y + ACCESS_HEIGHT / 2,
      },
      end = { x: target.position.x, y: target.position.y + ACCESS_HEIGHT / 2 };
    const sourcePort = routingPort(start, "right", obstacles, index),
      targetPort = routingPort(end, "left", obstacles, index);
    const route = orthogonalRoute(
      sourcePort,
      targetPort,
      obstacles,
      index,
      congestion,
    );
    const points = [start, sourcePort, ...route, targetPort, end];
    const labelBox = routeLabel(points, obstacles, labels, edge.data.label);
    return {
      ...edge,
      data: { ...edge.data, route, ...(labelBox ? { labelBox } : {}) },
    };
  });
}
