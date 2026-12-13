import { useState } from "react";
import { resolveTableTabs } from "../tableTabs.js";
import type { OpenTableTab } from "../tableTabs.js";
import { referencedRowKey } from "../foreignKeyNavigation.js";
import type { Table } from "../../shared/contracts/catalog.js";
import type { Grouping } from "../grouping.js";
export function useTableTabs(tables: Table[], grouping: Grouping) {
  const [tab, setTab] = useState("Canvas");
  const [openedTables, setOpenedTables] = useState<OpenTableTab[]>([]);
  const openTables = resolveTableTabs(openedTables, tables, grouping);
  const openTableByTab = new Map(
    openTables.map((opened) => [opened.tabId, opened]),
  );
  const tabItems = [
    "Canvas",
    ...openTables.map((opened) => opened.tabId),
    "SQL",
    "Settings",
    "Source",
    "Tools",
  ];
  const activeTab =
    tab.startsWith("table:") && !openTableByTab.has(tab) ? "Canvas" : tab;

  function openTable(tableId: string, filters?: OpenTableTab["filters"]) {
    const id = filters
      ? "reference:" + encodeURIComponent(referencedRowKey(tableId, filters))
      : tableId;
    setOpenedTables((current) =>
      current.some((entry) => entry.id === id)
        ? current
        : [...current, filters ? { id, tableId, filters } : { id, tableId }],
    );
    setTab("table:" + id);
  }
  function closeTable(id: string) {
    setOpenedTables((current) =>
      current.filter((entry) => "table:" + entry.id !== id),
    );
    if (tab === id) setTab("Canvas");
  }
  return {
    tab,
    setTab,
    openTables,
    openTableByTab,
    tabItems,
    activeTab,
    openTable,
    closeTable,
  };
}
