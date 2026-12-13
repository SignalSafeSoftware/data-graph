import type { ForeignKey } from "../shared/contracts/catalog.js";
import type {
  PreferencesStore,
  TableFilter,
  TableScope,
  TablePreferences,
} from "@signalsafe/data-table/configuration";
import {
  PREFERENCE_VERSION,
  preferenceScope,
} from "@signalsafe/data-table/preferences";

export function referencedRowFilters(
  key: ForeignKey,
  names: readonly string[],
  values: readonly (string | null)[],
): TableFilter[] | null {
  const filters: TableFilter[] = [];
  for (const [index, source] of key.sourceColumns.entries()) {
    const value = values[names.indexOf(source)];
    const target = key.targetColumns[index];
    if (value === undefined || value === null || !target) return null;
    filters.push({ column: target, operator: "equals", value });
  }
  return filters;
}

export function referencePreferences(
  scope: TableScope,
  tableId: string,
  filters: readonly TableFilter[],
): PreferencesStore {
  let current: TablePreferences = {
    version: PREFERENCE_VERSION,
    tableId,
    scope: preferenceScope(scope),
    pageSize: 25,
    page: 0,
    sort: [],
    filters,
  };
  return {
    read: () => current,
    write: (value) => {
      current = value;
    },
  };
}

export function referencedRowKey(
  tableId: string,
  filters: readonly TableFilter[],
): string {
  return JSON.stringify([
    tableId,
    [...filters]
      .sort((left, right) => left.column.localeCompare(right.column))
      .map((filter) => [
        filter.column,
        filter.operator,
        filter.value,
        filter.to,
      ]),
  ]);
}
