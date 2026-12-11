import {
  RESULT_LIMITS,
  resultFields,
  matchingResultWidths,
} from "./resultRows.js";
import { z } from "zod";
export const dataFilterSchema = z.strictObject({
  column: z.string().min(1).max(512),
  operator: z.enum([
    "equals",
    "notEquals",
    "contains",
    "startsWith",
    "greaterThan",
    "lessThan",
    "isNull",
    "isNotNull",
  ]),
  value: z.string().max(2000),
});
export const dataRequestSchema = z
  .strictObject({
    tableId: z.string().min(1).max(1024),
    columns: z
      .array(z.string().min(1).max(512))
      .min(1)
      .max(RESULT_LIMITS.columns),
    filters: z.array(dataFilterSchema).max(20),
    sort: z
      .array(
        z.strictObject({
          column: z.string().min(1).max(512),
          direction: z.enum(["asc", "desc"]),
        }),
      )
      .max(10),
    offset: z.number().int().min(0).max(1000000),
    limit: z.number().int().min(1).max(RESULT_LIMITS.rows),
  })
  .superRefine((value, context) => {
    for (const [field, names] of [
      ["columns", value.columns],
      ["sort", value.sort.map((item) => item.column)],
    ] as const)
      if (new Set(names).size !== names.length)
        context.addIssue({
          code: "custom",
          path: [field],
          message: "Columns must be unique.",
        });
  });
export const dataResponseSchema = z
  .strictObject({
    columns: z.array(z.string()).max(RESULT_LIMITS.columns),
    ...resultFields,
    offset: z.number().int().nonnegative(),
    limit: z.number().int().min(1).max(RESULT_LIMITS.rows),
  })
  .superRefine(matchingResultWidths("Row width does not match columns."));
export type DataRequest = z.infer<typeof dataRequestSchema>;
export type DataResponse = z.infer<typeof dataResponseSchema>;
