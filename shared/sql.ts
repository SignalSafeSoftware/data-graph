import {
  RESULT_LIMITS,
  resultFields,
  matchingResultWidths,
} from "./resultRows.js";
import { z } from "zod";
export const sqlRequestSchema = z.strictObject({
  sql: z.string().min(1).max(20000),
});
export const sqlResultSchema = z
  .strictObject({
    columns: z.array(z.string().max(512)).max(RESULT_LIMITS.columns),
    ...resultFields,
    durationMs: z.number().finite().nonnegative(),
  })
  .superRefine(
    matchingResultWidths("Result row width does not match columns."),
  );
export type SqlResult = z.infer<typeof sqlResultSchema>;
