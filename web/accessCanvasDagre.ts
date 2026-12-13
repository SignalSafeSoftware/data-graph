import dagre from "@dagrejs/dagre";
import type { AccessNode, AccessEdge } from "./accessCanvasTypes.js";
import { ACCESS_WIDTH, ACCESS_HEIGHT } from "./accessCanvasTypes.js";
export function layoutAccessNodes(nodes: AccessNode[], edges: AccessEdge[]) {
  const layout = new dagre.graphlib.Graph({ multigraph: true });
  layout.setGraph({
    rankdir: "LR",
    nodesep: 100,
    ranksep: 260,
    marginx: 50,
    marginy: 50,
  });
  layout.setDefaultEdgeLabel(() => ({}));
  for (const node of nodes)
    layout.setNode(node.id, { width: ACCESS_WIDTH, height: ACCESS_HEIGHT });
  for (const edge of edges)
    layout.setEdge(edge.source, edge.target, {}, edge.id);
  dagre.layout(layout);
  for (const node of nodes) {
    const point = layout.node(node.id);
    node.position = {
      x: point.x - ACCESS_WIDTH / 2,
      y: point.y - ACCESS_HEIGHT / 2,
    };
  }
}
