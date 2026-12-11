import type { ColumnLayoutStore } from "@signalsafe/data-table/column-layout";
import { z } from "zod";
import type {
  PreferencesStore,
  TableScope,
} from "@signalsafe/data-table/configuration";
import type { ThemeOptions } from "@signalsafe/data-table/theme";
export const COMPACT_TABLE_THEME = {
  density: "compact",
  striped: true,
  fontSize: ".8125rem",
  gap: ".25rem",
} satisfies ThemeOptions;
export function tableViewKey(scope: TableScope, tableId: string): string {
  return (
    "database-graph:table-view:" +
    JSON.stringify([scope.application, scope.company, scope.user, tableId])
  );
}
export function tablePreferences(key: string): PreferencesStore {
  return {
    read: () => {
      try {
        const stored = localStorage.getItem(key);
        return stored ? (JSON.parse(stored) as unknown) : undefined;
      } catch {
        return undefined;
      }
    },
    write: (value) => {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch {
        /* Optional preferences never prevent browsing. */
      }
    },
  };
}
const visibilitySchema = z
  .array(z.string().max(512))
  .max(200)
  .refine((names) => new Set(names).size === names.length);
export function loadVisibleColumns(
  key: string,
  available: readonly string[],
): Set<string> {
  try {
    const stored = localStorage.getItem(key + ":columns");
    const parsed = visibilitySchema.safeParse(
      stored ? JSON.parse(stored) : undefined,
    );
    if (parsed.success) {
      const names = parsed.data.filter((name) => available.includes(name));
      if (!parsed.data.length || names.length) return new Set(names);
    }
  } catch {
    /* Preserve unreadable preferences. */
  }
  return new Set(available);
}
export function saveVisibleColumns(
  key: string,
  names: ReadonlySet<string>,
): void {
  try {
    localStorage.setItem(key + ":columns", JSON.stringify([...names]));
  } catch {
    /* Optional preferences never prevent browsing. */
  }
}

export function tableColumnLayout(key: string): ColumnLayoutStore {
  return {
    read: () => {
      try {
        const value = localStorage.getItem(key + ":layout");
        return value ? (JSON.parse(value) as unknown) : undefined;
      } catch {
        return undefined;
      }
    },
    write: (value) => {
      try {
        localStorage.setItem(key + ":layout", JSON.stringify(value));
      } catch {
        /* Optional preferences never prevent browsing. */
      }
    },
  };
}
