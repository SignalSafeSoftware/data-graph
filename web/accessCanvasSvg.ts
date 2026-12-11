import type { GroupBounds } from "./graph.js";
import type { AccessNode, AccessEdge } from "./accessCanvasModel.js";
import { ACCESS_WIDTH, ACCESS_HEIGHT } from "./accessCanvasModel.js";
function xml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}
export function accessCanvasSvg(
  title: string,
  nodes: AccessNode[],
  edges: AccessEdge[],
  groups: GroupBounds[] = [],
) {
  const points = edges.flatMap((edge) => edge.data?.route ?? []);
  const boxes = [
    ...groups,
    ...nodes
      .filter((node) => !node.hidden)
      .map((node) => ({
        x: node.position.x,
        y: node.position.y,
        width: ACCESS_WIDTH,
        height: ACCESS_HEIGHT,
      })),
    ...edges.flatMap((edge) => {
      const box = edge.data?.labelBox;
      return box
        ? [
            {
              x: box.x - box.width / 2,
              y: box.y - box.height / 2,
              width: box.width,
              height: box.height,
            },
          ]
        : [];
    }),
  ];
  const x =
      Math.min(
        0,
        ...boxes.map((box) => box.x),
        ...points.map((point) => point.x),
      ) - 30,
    y =
      Math.min(
        0,
        ...boxes.map((box) => box.y),
        ...points.map((point) => point.y),
      ) - 30,
    width =
      Math.max(
        600,
        ...boxes.map((box) => box.x + box.width),
        ...points.map((point) => point.x),
      ) -
      x +
      30,
    height =
      Math.max(
        300,
        ...boxes.map((box) => box.y + box.height),
        ...points.map((point) => point.y),
      ) -
      y +
      30;
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${width} ${height}"><title>${xml(title)} — access graph</title><defs><marker id="arrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" fill="#64748b"/></marker></defs><rect x="${x}" y="${y}" width="${width}" height="${height}" fill="white"/><g font-family="sans-serif" fill="#172b3a">`,
  ];
  for (const group of groups)
    parts.push(
      `<rect x="${group.x}" y="${group.y}" width="${group.width}" height="${group.height}" rx="8" fill="none" stroke="#64748b"/><text x="${group.x}" y="${group.y - 10}" font-size="16">${xml(group.label)}</text>`,
    );
  const byId = new Map(nodes.map((node) => [node.id, node]));
  for (const edge of edges) {
    const source = byId.get(edge.source),
      target = byId.get(edge.target);
    if (!source || !target || !edge.data) continue;
    const route = edge.data.route ?? [];
    const path = [
      {
        x: source.position.x + ACCESS_WIDTH,
        y: source.position.y + ACCESS_HEIGHT / 2,
      },
      ...route,
      { x: target.position.x, y: target.position.y + ACCESS_HEIGHT / 2 },
    ];
    parts.push(
      `<polyline points="${path.map((point) => `${point.x},${point.y}`).join(" ")}" fill="none" stroke="${edge.data.highlighted ? "#315e85" : "#64748b"}" stroke-width="${edge.data.highlighted ? 3 : 1.5}" ${["inactive", "restricted", "unknown"].includes(edge.data.pathState) ? 'stroke-dasharray="7 5"' : ""} marker-end="url(#arrow)"/>`,
    );
    const label = edge.data.labelBox;
    if (label) {
      const lines =
        edge.data.label.match(
          new RegExp(`.{1,${Math.max(12, Math.floor(label.width / 6))}}`, "g"),
        ) ?? [];
      parts.push(
        `<rect x="${label.x - label.width / 2}" y="${label.y - label.height / 2}" width="${label.width}" height="${label.height}" fill="white"/><text text-anchor="middle" font-size="11">${lines.map((line, index) => `<tspan x="${label.x}" y="${label.y - label.height / 2 + 15 + index * 15}">${xml(line)}</tspan>`).join("")}</text>`,
      );
    }
  }
  for (const node of nodes.filter((node) => !node.hidden)) {
    const { x, y } = node.position;
    parts.push(
      `<g opacity="${node.data.dimmed ? 0.35 : 1}"><rect x="${x}" y="${y}" width="${ACCESS_WIDTH}" height="${ACCESS_HEIGHT}" rx="5" fill="white" stroke="${node.selected || node.data.pathState === "active" ? "#315e85" : "#64748b"}"/><rect x="${x + 1}" y="${y + 1}" width="${ACCESS_WIDTH - 2}" height="38" fill="#eef2f6"/><text x="${x + 12}" y="${y + 25}" font-size="13"><title>${xml(node.data.label)}</title>${xml(node.data.label.length > 37 ? node.data.label.slice(0, 36) + "…" : node.data.label)}</text><text x="${x + 12}" y="${y + 60}" font-size="11">${xml(node.data.kind)}</text>${node.data.summary.map((line, index) => `<text x="${x + 12}" y="${y + 82 + index * 20}" font-size="10"><title>${xml(line)}</title>${xml(line.length > 48 ? line.slice(0, 47) + "…" : line)}</text>`).join("")}</g>`,
    );
  }
  return parts.join("") + "</g></svg>";
}
