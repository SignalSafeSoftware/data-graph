import { z } from "zod";
import type { TableQuery } from "@signalsafe/data-table/configuration";
import type { DataRequest, DataResponse } from "../shared/data.js";
export const dataRowsPageSchema = z.strictObject({
  rows: z.array(
    z.strictObject({ id: z.string(), values: z.array(z.string().nullable()) }),
  ),
  total: z.number().int().nonnegative().nullable(),
  hasNext: z.boolean(),
});
export type DataRow = z.infer<typeof dataRowsPageSchema>["rows"][number];
export function tableDataRequest(
  tableId: string,
  columns: string[],
  query: TableQuery,
): DataRequest {
  return {
    tableId,
    columns,
    limit: query.pageSize,
    offset: query.page * query.pageSize,
    sort: query.sort.map((sort) => ({ ...sort })),
    filters: query.filters.map((filter) => {
      const operator = {
        contains: "contains",
        equals: "equals",
        notEqual: "notEquals",
        lessThan: "lessThan",
        greaterThan: "greaterThan",
        blank: "isNull",
        notBlank: "isNotNull",
        empty: "equals",
        notEmpty: "notEquals",
      } as const;
      if (filter.operator === "inRange")
        throw new Error("Range filters are unavailable for this column.");
      return {
        column: filter.column,
        operator: operator[filter.operator],
        value:
          filter.operator === "empty" || filter.operator === "notEmpty"
            ? ""
            : filter.value == null
              ? ""
              : String(filter.value),
      };
    }),
  };
}
export function dataPage(result: DataResponse) {
  return dataRowsPageSchema.parse({
    rows: result.rows.map((values, index) => ({
      id: String(result.offset + index),
      values,
    })),
    total: null,
    hasNext: result.hasMore,
  });
}
