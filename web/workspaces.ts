import { z } from "zod";
import { graphSchema } from "../shared/contracts/graph.js";
import type { Connection } from "../shared/contracts/connection.js";
import { groupingSchema } from "./grouping.js";
import { selectionSchema } from "./selection.js";
export const treeStateSchema = z.strictObject({
  query: z.string().max(500),
  closedSections: z.array(z.string()).max(5000),
  expanded: z.array(z.string()).max(5000),
  searchCollapsed: z.array(z.string()).max(5000),
  type: z.string().max(80),
});
export type TreeState = z.infer<typeof treeStateSchema>;
export const accessCanvasStateSchema = z.strictObject({
  layoutVersion: z.literal(2).optional(),
  layoutKey: z.string().optional(),
  positions: z
    .array(
      z.strictObject({
        key: z.string(),
        x: z.number().finite(),
        y: z.number().finite(),
      }),
    )
    .max(5000),
  viewport: z
    .strictObject({
      x: z.number().finite(),
      y: z.number().finite(),
      zoom: z.number().min(0.01).max(1.8),
    })
    .optional(),
});
export type AccessCanvasState = z.infer<typeof accessCanvasStateSchema>;
export const workspaceStateSchema = z.strictObject({
  onlyActiveAccessPaths: z.boolean().optional(),
  onlyUserAccessPaths: z.boolean().optional(),
  accessUserId: z.string().optional(),
  canvasMode: z.enum(["relations", "access"]).optional(),
  accessCanvas: accessCanvasStateSchema.optional(),
  grouping: groupingSchema,
  hiddenGroups: z.array(z.string()).max(1000),
  schema: z.string(),
  showAuxiliary: z.boolean(),
  neighbors: z.boolean(),
  grid: z.boolean(),
  minimap: z.boolean(),
  groupOrientation: z.enum(["rows", "columns", "grid"]),
  selection: selectionSchema,
  positions: z
    .array(
      z.strictObject({
        key: z.string(),
        x: z.number().finite(),
        y: z.number().finite(),
      }),
    )
    .max(5000),
  viewport: z.strictObject({
    x: z.number().finite(),
    y: z.number().finite(),
    zoom: z.number().min(0.01).max(1.8),
  }),
  focusKeys: z.array(z.string()).max(5000),
  focusNeighbors: z.boolean(),
  tree: treeStateSchema,
});
export type WorkspaceState = z.infer<typeof workspaceStateSchema>;
export const librarySchema = z.strictObject({
  version: z.literal(1),
  workspaces: z
    .array(
      z.strictObject({
        id: z.string(),
        name: z.string().min(1).max(100),
        connectionKey: z.string(),
        state: workspaceStateSchema,
      }),
    )
    .max(30),
  snapshots: z
    .array(
      z.strictObject({
        id: z.string(),
        name: z.string().min(1).max(100),
        graph: graphSchema,
      }),
    )
    .max(20),
  diagrams: z
    .array(
      z.strictObject({
        id: z.string(),
        name: z.string().min(1).max(100),
        connectionKey: z.string(),
        keys: z.array(z.string()).max(5000),
        neighbors: z.boolean(),
      }),
    )
    .max(30),
});
export type Library = z.infer<typeof librarySchema>;
export const LIBRARY_KEY = "database-graph.library.v1";
export function emptyLibrary(): Library {
  return {
    version: 1,
    workspaces: [],
    snapshots: [],
    diagrams: [],
  };
}
export interface LocalStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
export function readLibrary(store: LocalStore): Library {
  const raw = store.getItem(LIBRARY_KEY);
  if (!raw) return emptyLibrary();
  const stored = z.record(z.string(), z.unknown()).parse(JSON.parse(raw));
  const removedFields = ["profiles", "lastProfile", "bookmarks"];
  const needsMigration = removedFields.some((field) => field in stored);
  const retained = Object.fromEntries(
    Object.entries(stored).filter(([field]) => !removedFields.includes(field)),
  );
  const library = librarySchema.parse(retained);
  if (needsMigration) writeLibrary(store, library);
  return library;
}
export function writeLibrary(store: LocalStore, value: Library) {
  const text = JSON.stringify(librarySchema.parse(value));
  if (text.length > 8_000_000)
    throw new Error(
      "Saved catalog data exceeds 8 MB. Export and remove older snapshots.",
    );
  store.setItem(LIBRARY_KEY, text);
}
export function connectionKey(
  connection: Pick<
    Connection,
    "adapter" | "host" | "port" | "database" | "username" | "tls"
  >,
) {
  return JSON.stringify([
    connection.adapter,
    connection.host,
    connection.port,
    connection.database,
    connection.username,
    connection.tls,
  ]);
}
