import { z } from "zod";
export const healthSchema = z.strictObject({
  statsResetAt: z.iso.datetime().nullable(),
  relations: z.array(
    z.strictObject({
      tableId: z.string(),
      sizeBytes: z.number().nonnegative().nullable(),
      estimatedRows: z.number().nonnegative().nullable(),
      lastAnalyze: z.iso.datetime().nullable(),
    }),
  ),
  indexes: z.array(
    z.strictObject({
      tableId: z.string(),
      indexId: z.string(),
      scans: z.number().nonnegative().nullable(),
      sizeBytes: z.number().nonnegative().nullable(),
      valid: z.boolean().nullable(),
    }),
  ),
});
export type DatabaseHealth = z.infer<typeof healthSchema>;
