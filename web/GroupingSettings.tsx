import { DATABASE_TABLE_DEFAULTS } from "./databaseTable.js";
import { useMemo, useState } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { DataTable } from "@signalsafe/data-table/DataTable";
import type {
  TableConfig,
  TableScope,
  TableColumn,
} from "@signalsafe/data-table/configuration";
import { groupingSchema } from "./grouping.js";
import type { Grouping, GroupRule } from "./grouping.js";
import { GroupTextInput } from "./GroupTextInput.js";
import { GroupColorInput } from "./GroupColorInput.js";
import { tablePreferences, tableViewKey } from "./tableViewPreferences.js";
interface GroupRow extends GroupRule {
  id: string;
}
const fields = ["label", "prefix", "background", "foreground"] as const;
const labels = {
  label: "Group name",
  prefix: "Prefix",
  background: "BG color",
  foreground: "FG color",
};
const rowsFor = (rules: GroupRule[]): GroupRow[] =>
  rules.map((rule) => ({ ...rule, id: "prefix:" + rule.prefix }));
export function GroupingSettings({
  value,
  defaults,
  onApply,
  queryClient,
  scope,
  active,
}: Readonly<{
  value: Grouping;
  defaults: Grouping;
  onApply: (value: Grouping) => boolean;
  queryClient: QueryClient;
  scope: TableScope;
  active: boolean;
}>) {
  const [rows, setRows] = useState(() => rowsFor(value.rules));
  const [message, setMessage] = useState("");
  const key = tableViewKey(scope, "table-groups");
  const preferences = useMemo(() => tablePreferences(key), [key]);
  const update = (id: string, field: (typeof fields)[number], next: string) => {
    setMessage("");
    setRows((current) =>
      current.map((row) => (row.id === id ? { ...row, [field]: next } : row)),
    );
  };
  const config: TableConfig<GroupRow> = {
    id: "table-groups",
    caption: "Table groups",
    getRowId: (row) => row.id,
    columns: fields.map((field): TableColumn<GroupRow> => {
      return {
        id: field,
        label: labels[field],
        kind: "text",
        sizing: field === "label" || field === "prefix" ? "fill" : "auto",
        ...(field === "label" || field === "prefix" ? { minWidth: 160 } : {}),
        value: (row) => row[field] ?? "",
        operators: ["contains", "equals"],
        render: (row) =>
          field === "background" || field === "foreground" ? (
            <GroupColorInput
              foreground={field === "foreground"}
              label={`${field === "background" ? "Background" : "Foreground"} color for ${row.label || "new group"}`}
              value={row[field] ?? ""}
              onChange={(next) => update(row.id, field, next)}
            />
          ) : (
            <GroupTextInput
              label={`${field === "label" ? "Group name" : "Prefix"} for ${row.label || "new group"}`}
              maxLength={field === "label" ? 80 : 128}
              value={row[field]}
              onCommit={(next) => update(row.id, field, next)}
            />
          ),
      };
    }),
    defaultSort: [],
    ...DATABASE_TABLE_DEFAULTS,
    selection: "none",
    preferences,
    persistQuery: true,
    filterMode: "popup",
    actions: [
      {
        id: "remove",
        label: (row) => `Remove ${row.label || "new group"} group`,
        icon: "delete",
        run: (row) => {
          setMessage("");
          setRows((current) => current.filter((item) => item.id !== row.id));
        },
      },
    ],
  };
  const adapter = useMemo(
    () => ({ kind: "client" as const, key: "table-groups", rows }),
    [rows],
  );
  function apply() {
    const parsed = groupingSchema.safeParse({
      ...value,
      rules: rows.map((row) => ({
        label: row.label,
        prefix: row.prefix,
        ...(row.enabled !== undefined ? { enabled: row.enabled } : {}),
        ...(row.background !== undefined ? { background: row.background } : {}),
        ...(row.foreground !== undefined ? { foreground: row.foreground } : {}),
      })),
    });
    if (!parsed.success) {
      setMessage(
        "Enter a name and a unique nonempty prefix for each group, and choose Bootstrap colors. Maximum 100 groups.",
      );
      return;
    }
    setMessage(
      onApply(parsed.data)
        ? "Groups saved for this database in this browser."
        : "Groups applied for this session; browser storage is unavailable.",
    );
  }
  return (
    <section className="group-settings" aria-label="Table group settings">
      <DataTable
        config={config}
        adapter={adapter}
        scope={scope}
        queryClient={queryClient}
        active={active}
        checkboxColumn={{
          headerLabel: "Enable all groups on this page",
          label: (row) => `Enable ${row.label || "new group"} group`,
          state: (row) => row.enabled !== false,
          onChange: (row, enabled) => {
            setMessage("");
            setRows((current) =>
              current.map((item) =>
                item.id === row.id ? { ...item, enabled } : item,
              ),
            );
          },
          onPageChange: (page, enabled) => {
            setMessage("");
            const ids = new Set(page.map((row) => row.id));
            setRows((current) =>
              current.map((row) =>
                ids.has(row.id) ? { ...row, enabled } : row,
              ),
            );
          },
        }}
        toolbarButtons={
          <>
            <button
              type="button"
              className="data-table-icon"
              aria-label="Add group"
              title="Add group"
              disabled={rows.length >= 100}
              onClick={() => {
                setRows((current) => [
                  ...current,
                  { id: crypto.randomUUID(), label: "", prefix: "" },
                ]);
                setMessage("");
              }}
            >
              <i className="bi bi-plus-lg" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="data-table-icon"
              aria-label="Reset groups"
              title="Reset groups"
              onClick={() => {
                setRows(rowsFor(defaults.rules));
                setMessage("");
              }}
            >
              <i className="bi bi-arrow-counterclockwise" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="data-table-icon"
              aria-label="Apply groups"
              title="Apply groups"
              onClick={apply}
            >
              <i className="bi bi-check-lg" aria-hidden="true" />
            </button>
          </>
        }
      />
      {message && <output className="d-block mb-3">{message}</output>}
    </section>
  );
}
