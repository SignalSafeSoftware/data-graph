import { OBJECT_LABELS } from "./catalog.js";
import { catalogObjectKinds } from "../shared/contracts/catalog.js";
import type { TreeState } from "./workspaces.js";
import { ColumnKeyIcons } from "./ColumnKeyIcons.js";
import type { Grouping } from "./grouping.js";
import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { EditorPanel } from "@signalsafe/content-editor-react/EditorPanel";
import { EditorActionIcon } from "@signalsafe/content-editor-react/EditorActionIcon";
import type { DatabaseGraph } from "../shared/contracts/graph.js";
import { selectionKey } from "./selection.js";
import type { Selection } from "./selection.js";
import { SchemaIcon } from "./SchemaIcon.js";
import {
  databaseTreeRows,
  focusedTreeKey,
  treeKeyboardTarget,
} from "./graphTreeModel.js";
import type { TreeRow } from "./graphTreeModel.js";
interface Props {
  graph: DatabaseGraph;
  grouping: Grouping;
  hiddenGroups: ReadonlySet<string>;
  onToggleGroup: (key: string) => void;
  schema: string;
  selection: Selection;
  onSelect: (selection: Selection) => void;
  onOpenTable?: (tableId: string) => void;
  initialState?: TreeState;
  onStateChange?: (state: TreeState) => void;
}
export function DatabaseTree({
  graph,
  grouping,
  hiddenGroups,
  onToggleGroup,
  schema,
  selection,
  onSelect,
  onOpenTable,
  initialState,
  onStateChange,
}: Readonly<Props>) {
  const [query, setQuery] = useState(initialState?.query ?? "");
  const [closedSections, setClosedSections] = useState<ReadonlySet<string>>(
    new Set(initialState?.closedSections ?? ["users", "roles", "permissions"]),
  );
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(
    new Set(initialState?.expanded),
  );
  const [searchCollapsed, setSearchCollapsed] = useState<ReadonlySet<string>>(
    new Set(initialState?.searchCollapsed),
  );
  const [type, setType] = useState(initialState?.type ?? "all");
  useEffect(() => {
    onStateChange?.({
      query,
      closedSections: [...closedSections],
      expanded: [...expanded],
      searchCollapsed: [...searchCollapsed],
      type,
    });
  }, [query, closedSections, expanded, searchCollapsed, type, onStateChange]);
  const [focus, setFocus] = useState("database");
  const refs = useRef(new Map<string, HTMLDivElement>());
  const search = query.trim().toLocaleLowerCase();
  const toggle = (id: string, open: boolean) => {
    if (search) {
      setSearchCollapsed((current) => {
        const next = new Set(current);
        if (open) next.add(id);
        else next.delete(id);
        return next;
      });
      return;
    }
    setExpanded((current) => {
      const next = new Set(current);
      if (open) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const toggleFolder = (id: string, open: boolean) => {
    if (search) {
      toggle(id, open);
      return;
    }
    setClosedSections((current) => {
      const next = new Set(current);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });
  };
  const rows = databaseTreeRows({
    graph,
    grouping,
    hiddenGroups,
    onToggleGroup,
    schema,
    selection,
    onSelect,
    search,
    type,
    closedSections,
    expanded,
    searchCollapsed,
    toggle,
    toggleFolder,
    toggleSection: (id, open) =>
      setClosedSections((current) => {
        const next = new Set(current);
        if (open) next.add(id);
        else next.delete(id);
        return next;
      }),
  });
  const active = selectionKey(selection);
  const focusedKey = focusedTreeKey(rows, focus, active);
  function focusRow(key: string) {
    setFocus(key);
    refs.current.get(key)?.focus();
  }
  function keyboard(
    event: KeyboardEvent<HTMLDivElement>,
    row: TreeRow,
    index: number,
  ) {
    if (
      ![
        "ArrowDown",
        "ArrowUp",
        "Home",
        "End",
        "ArrowRight",
        "ArrowLeft",
        "Enter",
        " ",
      ].includes(event.key)
    )
      return;
    if (event.key === "Enter" || event.key === " ") {
      if (row.selection) onSelect(row.selection);
      else row.toggle?.();
    }
    const target = treeKeyboardTarget(event.key, row, index, rows);
    event.preventDefault();
    if (target) focusRow(target.key);
  }
  return (
    <aside
      className="component-outline database-outline"
      aria-label="Database tree"
    >
      <EditorPanel title="Explorer" fields={false}>
        <div className="database-search">
          <label className="visually-hidden" htmlFor="tree-search">
            Find a database object
          </label>
          <input
            className="form-control form-control-sm"
            id="tree-search"
            type="search"
            placeholder="Find database object…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSearchCollapsed(new Set());
            }}
          />
        </div>
        <label className="database-type-filter">
          <span className="visually-hidden">Object type</span>
          <select
            className="form-select form-select-sm"
            aria-label="Object type"
            value={type}
            onChange={(event) => setType(event.target.value)}
          >
            <option value="all">All object types</option>
            {[
              "table",
              "view",
              "materialized view",
              "column",
              "index",
              "constraint",
            ].map((value) => (
              <option key={value} value={value}>
                {value.charAt(0).toUpperCase() + value.slice(1)}
              </option>
            ))}
            {graph.provider.capabilities.users && (
              <option value="users">Users</option>
            )}
            {graph.provider.capabilities.roles && (
              <option value="roles">Roles</option>
            )}
            {graph.provider.capabilities.permissions && (
              <option value="permissions">Permissions</option>
            )}
            {catalogObjectKinds
              .filter((kind) =>
                graph.provider.capabilities.objects.includes(kind),
              )
              .map((kind) => (
                <option key={kind} value={kind}>
                  {OBJECT_LABELS[kind]}
                </option>
              ))}
          </select>
        </label>
        <div
          role="tree"
          aria-label="Database objects"
          className="database-tree editor-tree-list"
        >
          {rows.map((row, index) => (
            <div
              key={row.key}
              ref={(node) => {
                if (node) refs.current.set(row.key, node);
                else refs.current.delete(row.key);
              }}
              role="treeitem"
              data-kind={row.icon}
              data-table-name={row.tableName}
              aria-level={row.level}
              aria-selected={active === row.key}
              {...(row.expanded === undefined
                ? {}
                : { "aria-expanded": row.expanded })}
              tabIndex={focusedKey === row.key ? 0 : -1}
              className={
                "editor-list-row database-tree-row" +
                (active === row.key ? " selected" : "") +
                (row.visibility?.hidden ? " group-hidden" : "")
              }
              style={{ paddingInlineStart: (row.level - 1) * 14 + 4 }}
              onKeyDown={(e) => keyboard(e, row, index)}
              onFocus={() => setFocus(row.key)}
              onClick={() => {
                if (row.selection) onSelect(row.selection);
                else row.toggle?.();
                setFocus(row.key);
                if (row.selection?.kind === "table") {
                  const id = row.selection.tableId;
                  setExpanded((current) => new Set([...current, id]));
                  setSearchCollapsed((current) => {
                    const next = new Set(current);
                    next.delete(id);
                    return next;
                  });
                }
              }}
              title={row.tooltip ?? row.label}
            >
              {row.toggle ? (
                <button
                  className="editor-icon-action tree-disclosure"
                  tabIndex={-1}
                  aria-label={
                    (row.expanded ? "Collapse " : "Expand ") +
                    (row.tableName ?? row.label)
                  }
                  onClick={(e) => {
                    e.stopPropagation();
                    row.toggle?.();
                  }}
                >
                  <EditorActionIcon
                    action={row.expanded ? "expand" : "collapse"}
                  />
                </button>
              ) : (
                <span className="tree-disclosure" />
              )}
              <TreeRowIcon row={row} onOpenTable={onOpenTable} />
              <span className="tree-label">{row.label}</span>
              {row.badge && <small title={row.badge}>{row.badge}</small>}
              {row.visibility && (
                <button
                  type="button"
                  className="editor-icon-action group-visibility"
                  aria-label={`${row.visibility.hidden ? "Show" : "Hide"} ${row.label} group`}
                  title={`${row.visibility.hidden ? "Show" : "Hide"} group`}
                  onClick={(event) => {
                    event.stopPropagation();
                    row.visibility?.toggle();
                  }}
                >
                  <i
                    className={
                      row.visibility.hidden ? "bi bi-eye-slash" : "bi bi-eye"
                    }
                    aria-hidden="true"
                  />
                </button>
              )}
            </div>
          ))}
        </div>
        {rows.filter(
          (row) =>
            row.selection &&
            row.selection.kind !== "database" &&
            row.selection.kind !== "permissions",
        ).length === 0 &&
          search && (
            <p className="p-3 text-body-secondary">
              No matching database objects.
            </p>
          )}
      </EditorPanel>
    </aside>
  );
}

function TreeRowIcon({
  row,
  onOpenTable,
}: Readonly<{ row: TreeRow; onOpenTable: Props["onOpenTable"] }>) {
  if (row.columnKeys) return <ColumnKeyIcons {...row.columnKeys} />;
  if (row.selection?.kind === "table" && onOpenTable)
    return (
      <button
        type="button"
        className="editor-icon-action tree-table-open"
        aria-label={`Open ${row.tableName} table tab`}
        title="Open table · Data"
        onKeyDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          if (row.selection?.kind === "table")
            onOpenTable(row.selection.tableId);
        }}
      >
        <SchemaIcon kind={row.icon} />
      </button>
    );
  return <SchemaIcon kind={row.icon} />;
}
