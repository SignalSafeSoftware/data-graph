import {
  BOOTSTRAP_COLORS,
  groupColorSchema,
  resolveGroupColors,
} from "./groupColors.js";
import { z } from "zod";
import { compareGraphKeys } from "./graphOrdering.js";
import type { Connection } from "../shared/contracts/connection.js";
import type { Table } from "../shared/contracts/catalog.js";

const ruleSchema = z.strictObject({
  prefix: z.string().trim().min(1).max(128),
  label: z.string().trim().min(1).max(80),
  enabled: z.boolean().optional(),
  background: groupColorSchema,
  foreground: groupColorSchema,
});
export const groupingSchema = z.strictObject({
  enabled: z.boolean(),
  colorTables: z.boolean().optional(),
  rules: z
    .array(ruleSchema)
    .max(100)
    .refine(
      (rules) =>
        new Set(rules.map((rule) => rule.prefix)).size === rules.length,
      "Each prefix must be unique.",
    ),
});
export type GroupRule = z.infer<typeof ruleSchema>;
export type Grouping = z.infer<typeof groupingSchema>;
export interface TableGroup {
  key: string;
  label: string;
  tables: Table[];
}

export function defaultGrouping(tables: Table[]): Grouping {
  const prefixes = [
    ...new Set(
      tables.flatMap((table) => {
        const index = table.name.indexOf("_");
        return index > 0 ? [table.name.slice(0, index + 1)] : [];
      }),
    ),
  ].sort(compareGraphKeys);
  return {
    enabled: true,
    rules: prefixes.map((prefix) => ({
      prefix,
      label: prefix.charAt(0).toLocaleUpperCase() + prefix.slice(1, -1),
    })),
  };
}
function matchingRule(name: string, rules: GroupRule[]): GroupRule | undefined {
  return rules.reduce<GroupRule | undefined>(
    (best, rule) =>
      rule.enabled !== false &&
      name.startsWith(rule.prefix) &&
      (!best || rule.prefix.length > best.prefix.length)
        ? rule
        : best,
    undefined,
  );
}
export function displayTableName(table: Table, grouping: Grouping): string {
  return displayObjectName(table.name, grouping);
}
export function displayTablePath(table: Table, grouping: Grouping): string {
  if (!grouping.enabled) return table.name;
  const rule = matchingRule(table.name, grouping.rules);
  return `${rule?.label ?? "Other tables"} / ${displayTableName(table, grouping)}`;
}
export function namedGroups<T>(
  items: T[],
  grouping: Grouping,
  name: (item: T) => string,
  label: string,
): { key: string; label: string; items: T[] }[] {
  if (!grouping.enabled) return [{ key: "all", label, items }];
  const groups = grouping.rules
    .filter((rule) => rule.enabled !== false)
    .map((rule): { key: string; label: string; items: T[] } => ({
      key: "prefix:" + rule.prefix,
      label: rule.label,
      items: [],
    }));
  const other: { key: string; label: string; items: T[] } = {
    key: "other",
    label: "Other " + label.toLocaleLowerCase(),
    items: [],
  };
  for (const item of items) {
    const rule = matchingRule(name(item), grouping.rules);
    const match = groups.find(
      (group) => group.key === "prefix:" + rule?.prefix,
    );
    (match ?? other).items.push(item);
  }
  return [...groups, other].filter((group) => group.items.length > 0);
}
export function displayObjectName(name: string, grouping: Grouping): string {
  const rule = grouping.enabled
    ? matchingRule(name, grouping.rules)
    : undefined;
  return rule ? name.slice(rule.prefix.length) || name : name;
}
export function tableGroups(tables: Table[], grouping: Grouping): TableGroup[] {
  return namedGroups(tables, grouping, (table) => table.name, "Tables").map(
    ({ key, label, items }) => ({ key, label, tables: items }),
  );
}
export function groupingStorageKey(connection: Connection): string {
  return (
    "database-graph:groups:" +
    JSON.stringify([
      connection.host,
      connection.port,
      connection.database,
      connection.username,
    ])
  );
}
export function loadGrouping(key: string, tables: Table[]): Grouping {
  try {
    const stored = localStorage.getItem(key);
    if (stored) {
      const parsed = groupingSchema.safeParse(JSON.parse(stored));
      if (parsed.success) {
        if (JSON.stringify(parsed.data) !== stored)
          saveGrouping(key, parsed.data);
        return parsed.data;
      }
    }
  } catch {
    /* A blocked or corrupt preference never prevents database access. */
  }
  return defaultGrouping(tables);
}
export function saveGrouping(key: string, grouping: Grouping): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(grouping));
    return true;
  } catch {
    return false;
  }
}

export function hiddenGroupTableIds(
  tables: Table[],
  grouping: Grouping,
  hiddenGroups: ReadonlySet<string>,
): ReadonlySet<string> {
  return new Set(
    tableGroups(tables, grouping)
      .filter((group) => grouping.enabled && hiddenGroups.has(group.key))
      .flatMap((group) => group.tables.map((table) => table.id)),
  );
}

export function tableGroupColors(
  name: string,
  grouping: Grouping,
): { background?: string; foreground?: string } {
  if (!grouping.colorTables) return {};
  const rule = matchingRule(name, grouping.rules);
  if (!rule) return {};
  const color =
    BOOTSTRAP_COLORS[grouping.rules.indexOf(rule) % BOOTSTRAP_COLORS.length];
  return resolveGroupColors(rule.background || color, rule.foreground);
}
