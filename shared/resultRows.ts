import { z } from "zod";
export const RESULT_LIMITS = {
  columns: 200,
  rows: 100,
  cellCharacters: 10000,
  characterBudget: 1000000,
} as const;
export const resultFields = {
  rows: z
    .array(
      z
        .array(
          z
            .string()
            .max(RESULT_LIMITS.cellCharacters + 1)
            .nullable(),
        )
        .max(RESULT_LIMITS.columns),
    )
    .max(RESULT_LIMITS.rows),
  hasMore: z.boolean(),
  truncated: z.boolean(),
};
export function matchingResultWidths(message: string) {
  return (
    result: {
      columns: readonly string[];
      rows: readonly (readonly (string | null)[])[];
    },
    context: z.RefinementCtx,
  ) => {
    if (result.rows.some((row) => row.length !== result.columns.length))
      context.addIssue({ code: "custom", message });
  };
}
export function resultCellLimit(columns: number, rows: number): number {
  return Math.min(
    RESULT_LIMITS.cellCharacters,
    Math.floor(RESULT_LIMITS.characterBudget / Math.max(1, columns * rows)),
  );
}
