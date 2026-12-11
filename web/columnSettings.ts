import { z } from "zod";
import {
  loadVisibleColumns,
  saveVisibleColumns,
  tableColumnLayout,
} from "./tableViewPreferences.js";
const sizingSchema = z.enum(["auto", "fixed", "fill"]);
const savedLayoutSchema = z
  .array(
    z.object({
      column: z.string(),
      width: z.number().min(40).max(10000),
      sizing: sizingSchema.optional(),
    }),
  )
  .max(200);
const aliasesSchema = z.record(z.string(), z.string().max(200));
export interface ColumnSetting {
  name: string;
  shown: boolean;
  alias: string;
  sizing: z.infer<typeof sizingSchema>;
  width: number;
}
export function loadColumnSettings(
  key: string,
  names: readonly string[],
  defaultSizing: ColumnSetting["sizing"] = "fill",
): ColumnSetting[] {
  const visible = loadVisibleColumns(key, names);
  const layout = savedLayoutSchema.safeParse(tableColumnLayout(key).read());
  let aliases: Record<string, string> = {};
  try {
    const parsed = aliasesSchema.safeParse(
      JSON.parse(localStorage.getItem(key + ":aliases") ?? "{}"),
    );
    if (parsed.success) aliases = parsed.data;
  } catch {
    /* Preserve unreadable optional preferences. */
  }
  const saved = layout.success ? layout.data : [];
  const order = [
    ...new Set([...saved.map((column) => column.column), ...names]),
  ].filter((name) => names.includes(name));
  return order.map((name) => {
    const column = saved.find((item) => item.column === name);
    return {
      name,
      shown: visible.has(name),
      alias: aliases[name] ?? "",
      sizing: column?.sizing ?? (column ? "fixed" : defaultSizing),
      width: column?.width ?? 200,
    };
  });
}
export function saveColumnSettings(
  key: string,
  columns: readonly ColumnSetting[],
): void {
  saveVisibleColumns(
    key,
    new Set(
      columns.filter((column) => column.shown).map((column) => column.name),
    ),
  );
  tableColumnLayout(key).write(
    columns.map(({ name, width, sizing }) => ({ column: name, width, sizing })),
  );
  try {
    localStorage.setItem(
      key + ":aliases",
      JSON.stringify(
        Object.fromEntries(
          columns.map(({ name, alias }) => [name, alias.trim()]),
        ),
      ),
    );
  } catch {
    /* Optional preferences never prevent browsing. */
  }
}
