import type { GroupBounds } from "./canvasTypes.js";
import type { AccessNode, AccessEdge } from "./accessCanvasTypes.js";
import { ACCESS_WIDTH } from "./accessCanvasTypes.js";
import { ACCESS_HEIGHT } from "./accessCanvasTypes.js";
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
  parts.push(
    ...edges.map((edge) => accessEdgeSvg(edge, byId)),
    ...nodes.filter((node) => !node.hidden).map(accessNodeSvg),
  );
  return parts.join("") + "</g></svg>";
}
function accessEdgeSvg(edge: AccessEdge, byId: Map<string, AccessNode>) {
  const source = byId.get(edge.source),
    target = byId.get(edge.target);
  if (!source || !target || !edge.data) return "";
  const path = [
    {
      x: source.position.x + ACCESS_WIDTH,
      y: source.position.y + ACCESS_HEIGHT / 2,
    },
    ...(edge.data.route ?? []),
    { x: target.position.x, y: target.position.y + ACCESS_HEIGHT / 2 },
  ];
  const points = path.map((point) => point.x + "," + point.y).join(" ");
  const dashed = ["inactive", "restricted", "unknown"].includes(
    edge.data.pathState,
  )
    ? 'stroke-dasharray="7 5"'
    : "";
  const line = `<polyline points="${points}" fill="none" stroke="${edge.data.highlighted ? "#315e85" : "#64748b"}" stroke-width="${edge.data.highlighted ? 3 : 1.5}" ${dashed} marker-end="url(#arrow)"/>`;
  const label = edge.data.labelBox;
  if (!label) return line;
  const linePattern = new RegExp(
    `.{1,${Math.max(12, Math.floor(label.width / 6))}}`,
    "g",
  );
  const lines = [...edge.data.label.matchAll(linePattern)].map(
    (match) => match[0],
  );
  const text = lines
    .map(
      (text, index) =>
        `<tspan x="${label.x}" y="${label.y - label.height / 2 + 15 + index * 15}">${xml(text)}</tspan>`,
    )
    .join("");
  return (
    line +
    `<rect x="${label.x - label.width / 2}" y="${label.y - label.height / 2}" width="${label.width}" height="${label.height}" fill="white"/><text text-anchor="middle" font-size="11">${text}</text>`
  );
}
function accessNodeSvg(node: AccessNode) {
  const { x, y } = node.position;
  const summary = node.data.summary
    .map(
      (line, index) =>
        `<text x="${x + 12}" y="${y + 82 + index * 20}" font-size="10"><title>${xml(line)}</title>${xml(line.length > 48 ? line.slice(0, 47) + "…" : line)}</text>`,
    )
    .join("");
  return `<g opacity="${node.data.dimmed ? 0.35 : 1}"><rect x="${x}" y="${y}" width="${ACCESS_WIDTH}" height="${ACCESS_HEIGHT}" rx="5" fill="white" stroke="${node.selected || node.data.pathState === "active" ? "#315e85" : "#64748b"}"/><rect x="${x + 1}" y="${y + 1}" width="${ACCESS_WIDTH - 2}" height="38" fill="#eef2f6"/><text x="${x + 12}" y="${y + 25}" font-size="13"><title>${xml(node.data.label)}</title>${xml(node.data.label.length > 37 ? node.data.label.slice(0, 36) + "…" : node.data.label)}</text><text x="${x + 12}" y="${y + 60}" font-size="11">${xml(node.data.kind)}</text>${summary}</g>`;
}
