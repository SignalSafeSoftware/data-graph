import type { PDFPage, PDFFont, RGB } from "pdf-lib";
import type { DatabaseGraph, Table } from "../shared/contracts.js";
import type { TableNode, Relationship, GroupBounds } from "./graph.js";
import { TABLE_WIDTH, tableHeight } from "./graph.js";
export interface DiagramScene {
  title: string;
  nodes: TableNode[];
  edges: Relationship[];
  groups: GroupBounds[];
}
function xml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}
function edgePoints(scene: DiagramScene, edge: Relationship) {
  const source = scene.nodes.find((node) => node.id === edge.source),
    target = scene.nodes.find((node) => node.id === edge.target);
  const route = edge.data?.route ?? [];
  const first = route[0],
    last = route.at(-1);
  if (!source || !target || !first || !last) return route;
  const column = (handle: string | null | undefined) =>
    decodeURIComponent((handle ?? "").split(":")[1] ?? "");
  const sy =
    source.position.y +
    39 +
    (Math.max(
      0,
      source.data.table.columns.findIndex(
        (item) => item.name === column(edge.sourceHandle),
      ),
    ) +
      0.5) *
      29;
  const ty =
    target.position.y +
    39 +
    (Math.max(
      0,
      target.data.table.columns.findIndex(
        (item) => item.name === column(edge.targetHandle),
      ),
    ) +
      0.5) *
      29;
  const sx =
    source.position.x +
    (edge.sourceHandle?.endsWith(":left") ? 0 : TABLE_WIDTH);
  const tx =
    target.position.x +
    (edge.targetHandle?.endsWith(":right") ? TABLE_WIDTH : 0);
  return [
    { x: sx, y: sy },
    { x: first.x, y: sy },
    ...route,
    { x: last.x, y: ty },
    { x: tx, y: ty },
  ];
}
function labelLines(text: string, width: number) {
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
      `<rect x="${x}" y="${y}" width="${TABLE_WIDTH}" height="${tableHeight(table)}" rx="5" fill="white" stroke="#506070"/><rect x="${x + 1}" y="${y + 1}" width="${TABLE_WIDTH - 2}" height="37" fill="#e8eef3"/><text x="${x + 10}" y="${y + 25}" font-size="14" font-weight="bold">${xml(node.data.displayName ?? table.name)}</text>`,
    );
    table.columns.forEach((column, index) => {
      const rowY = y + 39 + index * 29;
      parts.push(
        `<line x1="${x}" x2="${x + TABLE_WIDTH}" y1="${rowY}" y2="${rowY}" stroke="#d5dde3"/><text x="${x + 8}" y="${rowY + 19}" font-size="11">${xml((column.primaryKey ? "◆ " : "") + column.name)}</text><text x="${x + TABLE_WIDTH - 8}" y="${rowY + 19}" font-size="9" text-anchor="end">${xml(column.type)}</text>`,
      );
    });
  }
  return parts.join("") + "</g></svg>";
}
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
      const rowY = y + 39 + index * 29;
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
function quoted(graph: DatabaseGraph, name: string) {
  const quote = graph.connection.adapter === "mysql" ? "`" : '"';
  return quote + name.replaceAll(quote, quote + quote) + quote;
}
function columnGeneration(
  graph: DatabaseGraph,
  column: Table["columns"][number],
): string {
  if (column.generated) {
    let expression = column.generated;
    if (graph.connection.adapter === "postgresql")
      expression = column.defaultValue ?? "";
    return ` GENERATED ALWAYS AS (${expression}) STORED`;
  }
  if (column.identity && graph.connection.adapter === "mysql")
    return " AUTO_INCREMENT";
  if (column.identity && graph.connection.adapter === "postgresql") {
    const mode = column.identity === "a" ? "ALWAYS" : "BY DEFAULT";
    return ` GENERATED ${mode} AS IDENTITY`;
  }
  return column.defaultValue === null ? "" : " DEFAULT " + column.defaultValue;
}
function tableStatements(graph: DatabaseGraph, table: Table): string[] {
  const name = quoted(graph, table.schema) + "." + quoted(graph, table.name);
  if (table.kind === "view" || table.kind === "materialized view") {
    if (!table.definition) return [];
    const kind =
      table.kind === "materialized view" ? "MATERIALIZED VIEW" : "VIEW";
    return [
      `CREATE ${kind} ${name} AS\n${table.definition.replace(/;\s*$/, "")};`,
    ];
  }
  const columns = table.columns.map((column) => {
    const generation = columnGeneration(graph, column);
    const nullable = column.nullable ? "" : " NOT NULL";
    return `  ${quoted(graph, column.name)} ${column.type}${generation}${nullable}`;
  });
  const constraints = table.constraints.map(
    (constraint) =>
      `ALTER TABLE ${name} ADD CONSTRAINT ${quoted(graph, constraint.name)} ${constraint.definition};`,
  );
  const indexes = table.indexes
    .filter(
      (index) =>
        !index.primary &&
        !table.constraints.some(
          (constraint) =>
            constraint.name === index.name && constraint.kind === "unique",
        ),
    )
    .map((index) =>
      graph.connection.adapter === "mysql"
        ? `ALTER TABLE ${name} ADD ${index.definition};`
        : index.definition.replace(/;\s*$/, "") + ";",
    );
  return [
    `CREATE TABLE ${name} (\n${columns.join(",\n")}\n);`,
    ...constraints,
    ...indexes,
  ];
}
export function schemaSql(graph: DatabaseGraph): string {
  const lines = [
    "-- Read-only schema reference; contains no rows or credentials.",
    "-- Review dependency order and dialect before executing these definitions. Routine/trigger bodies and partition bounds may be reference fragments, not complete CREATE statements.",
    ...graph.tables.flatMap((table) => tableStatements(graph, table)),
    ...graph.objects.flatMap((object) =>
      object.definition
        ? [
            `-- ${object.kind}: ${object.schema}.${object.identity}\n${object.definition}`,
          ]
        : [],
    ),
  ];
  return lines.join("\n\n") + "\n";
}

function md(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("|", String.raw`\|`)
    .replaceAll("\n", " ");
}
export function schemaMarkdown(graph: DatabaseGraph) {
  const lines = [
    `# ${md(graph.connection.database)} schema`,
    `Captured ${graph.capturedAt}. ${graph.provider.label}. Metadata only; no rows.`,
    "",
  ];
  for (const table of graph.tables) {
    lines.push(
      `## ${md(table.schema + "." + table.name)}`,
      `Kind: ${table.kind}`,
      "",
      "| Column | Type | Nullable | Primary key |",
      "|---|---|---|---|",
      ...table.columns.map(
        (column) =>
          `| ${md(column.name)} | ${md(column.type)} | ${column.nullable ? "Yes" : "No"} | ${column.primaryKey ? "Yes" : "No"} |`,
      ),
      "",
    );
  }
  for (const object of graph.objects)
    lines.push(
      `## ${md(object.kind + ": " + object.schema + "." + object.identity)}`,
      ...object.attributes.map(
        (item) => `- ${md(item.name)}: ${md(item.value ?? "Unknown")}`,
      ),
      "",
    );
  return lines.join("\n");
}
export function downloadFile(
  name: string,
  data: string | Uint8Array,
  mime: string,
) {
  const bytes = typeof data === "string" ? data : Uint8Array.from(data);
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type CatalogExportFormat = "json" | "svg" | "pdf" | "sql" | "markdown";
interface CatalogExportContext {
  graph: DatabaseGraph;
  scene: DiagramScene;
  canvasMode: "relations" | "access";
  accessSvg: () => string;
  loadFont: () => Promise<Uint8Array>;
}
interface CatalogExport {
  filename: string;
  data: string | Uint8Array;
  mediaType: string;
}
/** Serialize one chosen view before the host downloads it; unsupported formats fail before IO. */
export async function prepareCatalogExport(
  format: CatalogExportFormat,
  context: Readonly<CatalogExportContext>,
): Promise<CatalogExport> {
  const { graph, scene } = context;
  switch (format) {
    case "json":
      return {
        filename: "database-schema.json",
        data: JSON.stringify(graph, null, 2),
        mediaType: "application/json",
      };
    case "svg":
      return {
        filename: "database-diagram.svg",
        data:
          context.canvasMode === "access"
            ? context.accessSvg()
            : diagramSvg(scene),
        mediaType: "image/svg+xml",
      };
    case "pdf":
      if (context.canvasMode === "access")
        throw new Error(
          "Choose SVG to export the access diagram. PDF exports are available for table diagrams.",
        );
      return {
        filename: "database-diagram.pdf",
        data: await diagramPdf(scene, await context.loadFont()),
        mediaType: "application/pdf",
      };
    case "sql":
      return {
        filename: "database-schema.sql",
        data: schemaSql(graph),
        mediaType: "text/plain",
      };
    case "markdown":
      return {
        filename: "database-schema.md",
        data: schemaMarkdown(graph),
        mediaType: "text/markdown",
      };
  }
}
