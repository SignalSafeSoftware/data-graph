import type { DatabaseGraph } from "../shared/contracts/graph.js";
import type { DiagramScene } from "./exports/scene.js";
import { diagramSvg } from "./exports/svg.js";
import { diagramPdf } from "./exports/pdf.js";
import { schemaSql } from "./exports/sql.js";
import { schemaMarkdown } from "./exports/markdown.js";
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
