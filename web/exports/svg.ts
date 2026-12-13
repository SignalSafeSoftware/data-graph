import {
  TABLE_WIDTH,
  ROW_HEIGHT,
  TABLE_COLUMN_TOP,
  TABLE_HEADER_HEIGHT,
  tableHeight,
} from "../tableGeometry.js";
import { edgePoints, labelLines, sceneBounds } from "./scene.js";
import type { DiagramScene } from "./scene.js";
function xml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}
export function diagramSvg(scene: DiagramScene): string {
  const b = sceneBounds(scene),
    parts = [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.x} ${b.y} ${b.width} ${b.height}" width="${b.width}" height="${b.height}"><title>${xml(scene.title)}</title><rect x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}" fill="white"/><g font-family="sans-serif" fill="#172b3a">`,
    ];
  for (const group of scene.groups)
    parts.push(
      `<rect x="${group.x}" y="${group.y}" width="${group.width}" height="${group.height}" rx="5" fill="none" stroke="#85929e"/><text x="${group.x + 8}" y="${group.y + 20}" font-size="16">${xml(group.label)}</text>`,
    );
  for (const edge of scene.edges) {
    const route = edgePoints(scene, edge);
    if (route?.length) {
      const points = route.map((point) => point.x + "," + point.y).join(" ");
      parts.push(
        `<polyline points="${points}" fill="none" stroke="#667788" stroke-width="1.5"/>`,
      );
    }
    const data = edge.data;
    if (data?.label) {
      const label = data.label;
      parts.push(
        `<rect x="${label.x - label.width / 2}" y="${label.y - label.height / 2}" width="${label.width}" height="${label.height}" fill="white" stroke="#d5dde3"/><text text-anchor="middle" font-size="9">${labelLines(
          data.foreignKey.name,
          label.width - 12,
        )
          .map(
            (line, index) =>
              `<tspan x="${label.x}" y="${label.y - label.height / 2 + 12 + index * 12}">${xml(line)}</tspan>`,
          )
          .join("")}</text>`,
      );
    }
  }
  for (const node of scene.nodes.filter((item) => !item.hidden)) {
    const { x, y } = node.position,
      table = node.data.table;
    parts.push(
      `<rect x="${x}" y="${y}" width="${TABLE_WIDTH}" height="${tableHeight(table)}" rx="5" fill="white" stroke="#506070"/><rect x="${x + 1}" y="${y + 1}" width="${TABLE_WIDTH - 2}" height="${TABLE_HEADER_HEIGHT}" fill="#e8eef3"/><text x="${x + 10}" y="${y + 25}" font-size="14" font-weight="bold">${xml(node.data.displayName ?? table.name)}</text>`,
    );
    table.columns.forEach((column, index) => {
      const rowY = y + TABLE_COLUMN_TOP + index * ROW_HEIGHT;
      parts.push(
        `<line x1="${x}" x2="${x + TABLE_WIDTH}" y1="${rowY}" y2="${rowY}" stroke="#d5dde3"/><text x="${x + 8}" y="${rowY + 19}" font-size="11">${xml((column.primaryKey ? "◆ " : "") + column.name)}</text><text x="${x + TABLE_WIDTH - 8}" y="${rowY + 19}" font-size="9" text-anchor="end">${xml(column.type)}</text>`,
      );
    });
  }
  return parts.join("") + "</g></svg>";
}
