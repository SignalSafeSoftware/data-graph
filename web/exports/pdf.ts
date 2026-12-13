import type { PDFPage, PDFFont, RGB } from "pdf-lib";
import {
  TABLE_WIDTH,
  ROW_HEIGHT,
  TABLE_COLUMN_TOP,
  tableHeight,
} from "../tableGeometry.js";
import { edgePoints, labelLines, sceneBounds } from "./scene.js";
import type { DiagramScene } from "./scene.js";
interface PdfPageDrawing {
  page: PDFPage;
  font: PDFFont;
  rgb: (red: number, green: number, blue: number) => RGB;
  scale: number;
  px: (x: number) => number;
  py: (y: number) => number;
  safe: (text: string) => string;
  viewport: { x: number; y: number; width: number; height: number };
}
function drawPdfGroups(scene: DiagramScene, drawing: Readonly<PdfPageDrawing>) {
  const { page, font, rgb, scale, px, py, safe } = drawing;
  for (const group of scene.groups) {
    page.drawRectangle({
      x: px(group.x),
      y: py(group.y + group.height),
      width: group.width * scale,
      height: group.height * scale,
      borderColor: rgb(0.5, 0.57, 0.62),
      borderWidth: 0.8,
    });
    page.drawText(safe(group.label), {
      x: px(group.x + 8),
      y: py(group.y + 20),
      size: 12,
      font,
    });
  }
}
function drawPdfRelationships(
  scene: DiagramScene,
  drawing: Readonly<PdfPageDrawing>,
) {
  const { page, font, rgb, scale, px, py, safe } = drawing;
  for (const edge of scene.edges) {
    const route = edgePoints(scene, edge);
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1],
        b = route[i];
      if (a && b)
        page.drawLine({
          start: { x: px(a.x), y: py(a.y) },
          end: { x: px(b.x), y: py(b.y) },
          thickness: 0.6,
          color: rgb(0.45, 0.5, 0.55),
        });
    }
  }
  for (const edge of scene.edges) {
    const data = edge.data;
    if (!data?.label) continue;
    const label = data.label;
    page.drawRectangle({
      x: px(label.x - label.width / 2),
      y: py(label.y + label.height / 2),
      width: label.width * scale,
      height: label.height * scale,
      color: rgb(1, 1, 1),
    });
    labelLines(data.foreignKey.name, label.width - 12).forEach((line, index) =>
      page.drawText(safe(line), {
        x: px(label.x - label.width / 2 + 6),
        y: py(label.y - label.height / 2 + 12 + index * 12),
        size: 7,
        font,
      }),
    );
  }
}
function drawPdfTables(scene: DiagramScene, drawing: Readonly<PdfPageDrawing>) {
  const { page, font, rgb, scale, px, py, safe, viewport } = drawing;
  const { x: originX, y: originY, width: tileW, height: tileH } = viewport;
  for (const node of scene.nodes.filter((item) => !item.hidden)) {
    const { x, y } = node.position,
      h = tableHeight(node.data.table);
    if (
      x + TABLE_WIDTH < originX ||
      x > originX + tileW ||
      y + h < originY ||
      y > originY + tileH
    )
      continue;
    page.drawRectangle({
      x: px(x),
      y: py(y + h),
      width: TABLE_WIDTH * scale,
      height: h * scale,
      color: rgb(1, 1, 1),
      borderColor: rgb(0.3, 0.4, 0.5),
      borderWidth: 0.8,
    });
    page.drawText(safe(node.data.displayName ?? node.data.table.name), {
      x: px(x + 8),
      y: py(y + 25),
      size: 11,
      font,
    });
    node.data.table.columns.forEach((field, index) => {
      const rowY = y + TABLE_COLUMN_TOP + index * ROW_HEIGHT;
      page.drawLine({
        start: { x: px(x), y: py(rowY) },
        end: { x: px(x + TABLE_WIDTH), y: py(rowY) },
        thickness: 0.3,
        color: rgb(0.8, 0.84, 0.87),
      });
      page.drawText(safe(field.name), {
        x: px(x + 8),
        y: py(rowY + 19),
        size: 8,
        font,
      });
      const type = safe(field.type);
      page.drawText(type, {
        x: px(x + TABLE_WIDTH - 8) - font.widthOfTextAtSize(type, 7),
        y: py(rowY + 19),
        size: 7,
        font,
      });
    });
  }
}
export async function diagramPdf(
  scene: DiagramScene,
  fontBytes: Uint8Array,
): Promise<Uint8Array> {
  const {
    PDFDocument,
    rgb,
    pushGraphicsState,
    popGraphicsState,
    rectangle,
    clip,
    endPath,
  } = await import("pdf-lib");
  const { default: fontkit } = await import("@pdf-lib/fontkit");
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(fontBytes, { subset: true });
  const chars = new Set(
    font.getCharacterSet().map((code) => String.fromCodePoint(code)),
  );
  const safe = (text: string) => {
    if ([...text].some((character) => !chars.has(character)))
      throw new Error(
        "This PDF font does not support one or more characters. Export SVG to preserve the complete text.",
      );
    return text;
  };
  const bounds = sceneBounds(scene),
    pageW = 1190,
    pageH = 842,
    margin = 28,
    scale = 0.8,
    tileW = (pageW - margin * 2) / scale,
    tileH = (pageH - margin * 2 - 28) / scale,
    columns = Math.max(1, Math.ceil(bounds.width / tileW)),
    rows = Math.max(1, Math.ceil(bounds.height / tileH));
  if (rows * columns > 100)
    throw new Error(
      "This diagram needs more than 100 readable PDF pages. Choose a focused diagram before exporting.",
    );
  for (let row = 0; row < rows; row++)
    for (let column = 0; column < columns; column++) {
      const page = doc.addPage([pageW, pageH]),
        originX = bounds.x + column * tileW,
        originY = bounds.y + row * tileH;
      page.drawText(
        safe(
          `${scene.title} — tile ${column + 1}/${columns}, ${row + 1}/${rows}`,
        ),
        {
          x: margin,
          y: pageH - margin,
          size: 10,
          font,
          color: rgb(0.1, 0.15, 0.2),
        },
      );
      page.pushOperators(
        pushGraphicsState(),
        rectangle(margin, margin, pageW - margin * 2, pageH - margin * 2 - 28),
        clip(),
        endPath(),
      );
      const px = (x: number) => margin + (x - originX) * scale,
        py = (y: number) => pageH - margin - 28 - (y - originY) * scale;
      const drawing = {
        page,
        font,
        rgb,
        scale,
        px,
        py,
        safe,
        viewport: { x: originX, y: originY, width: tileW, height: tileH },
      };
      drawPdfGroups(scene, drawing);
      drawPdfRelationships(scene, drawing);
      drawPdfTables(scene, drawing);
      page.pushOperators(popGraphicsState());
    }
  doc.setTitle(scene.title);
  return doc.save();
}
