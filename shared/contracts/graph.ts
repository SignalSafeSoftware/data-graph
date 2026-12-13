import { z } from "zod";
import { connectionSchema } from "./connection.js";
import {
  catalogObjectSchema,
  dependencySchema,
  providerSchema,
  tableSchema,
  foreignKeySchema,
} from "./catalog.js";
import { accessSchema } from "./access.js";
import { healthSchema } from "./health.js";
export const graphSchema = z.strictObject({
  objects: z.array(catalogObjectSchema),
  dependencies: z.array(dependencySchema),
  health: healthSchema,
  access: accessSchema,
  provider: providerSchema,
  connection: connectionSchema,
  capturedAt: z.iso.datetime(),
  tables: z.array(tableSchema),
  foreignKeys: z.array(foreignKeySchema),
});
export type DatabaseGraph = z.infer<typeof graphSchema>;
