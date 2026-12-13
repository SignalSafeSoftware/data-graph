import { useState } from "react";
import { prepareCatalogExport } from "../exports.js";
import type { CatalogExportFormat } from "../exports.js";
import { downloadFile } from "../exports/download.js";
import fontUrl from "@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff?url";
type Context = Omit<Parameters<typeof prepareCatalogExport>[1], "loadFont">;
export function useCatalogExport(
  context: Context,
  setNotice: (notice: string) => void,
) {
  const [exporting, setExporting] = useState(false);
  async function exportCatalog(format: CatalogExportFormat) {
    setExporting(true);
    setNotice("");
    try {
      const artifact = await prepareCatalogExport(format, {
        ...context,
        loadFont: async () => {
          const response = await fetch(fontUrl);
          if (!response.ok)
            throw new Error("The export font could not be loaded.");
          return new Uint8Array(await response.arrayBuffer());
        },
      });
      downloadFile(artifact.filename, artifact.data, artifact.mediaType);
      setNotice("Export prepared.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Export failed.");
    } finally {
      setExporting(false);
    }
  }
  return { exporting, exportCatalog };
}
