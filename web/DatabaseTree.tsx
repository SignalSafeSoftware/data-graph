import { isDatabaseRole, isDatabaseUser } from "./access.js";
import { OBJECT_LABELS } from "./catalog.js";
import { catalogObjectKinds } from "../shared/contracts.js";
import type { TreeState } from "./workspaces.js";
import { ColumnKeyIcons } from "./ColumnKeyIcons.js";
import { foreignKeyColumns } from "./columnKeys.js";
import {
  tableGroups,
  displayTableName,
  namedGroups,
  displayObjectName,
} from "./grouping.js";
import type { Grouping } from "./grouping.js";
import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { EditorPanel } from "@signalsafe/content-editor-react/EditorPanel";
import { EditorActionIcon } from "@signalsafe/content-editor-react/EditorActionIcon";
import type { DatabaseGraph } from "../shared/contracts.js";
import { selectionKey } from "./selection.js";
import type { Selection } from "./selection.js";
import { SchemaIcon } from "./SchemaIcon.js";
import type { SchemaIconKind } from "./SchemaIcon.js";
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
interface TreeRow {
  key: string;
  label: string;
  level: number;
  parent: string | null;
  selection?: Selection;
  icon: SchemaIconKind;
  columnKeys?: { primaryKey: boolean; foreignKey: boolean };
  expanded?: boolean;
  toggle?: () => void;
  badge?: string;
  tableName?: string;
  tooltip?: string;
  visibility?: { hidden: boolean; toggle: () => void };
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
}: Props) {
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
  const tables = graph.tables.filter(
    (t) =>
      [
        "all",
        "table",
        "view",
        "materialized view",
        "column",
        "index",
        "constraint",
      ].includes(type) &&
      (type !== "table" ||
        (t.kind !== "view" && t.kind !== "materialized view")) &&
      (type !== "view" || t.kind === "view") &&
      (type !== "materialized view" || t.kind === "materialized view") &&
      (!schema || t.schema === schema) &&
      ((t.schema + "." + t.name).toLocaleLowerCase().includes(search) ||
        t.columns.some((c) => c.name.toLocaleLowerCase().includes(search)) ||
        (graph.provider.capabilities.indexes &&
          t.indexes.some((index) =>
            index.name.toLocaleLowerCase().includes(search),
          )) ||
        t.constraints.some(
          (constraint) =>
            graph.provider.capabilities.constraints.includes(constraint.kind) &&
            constraint.name.toLocaleLowerCase().includes(search),
        )),
  );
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
  const rows: TreeRow[] = [];
  const sections = [
    {
      key: "database",
      label: "Tables",
      icon: "database" as const,
      tables: tables.filter(
        (t) => t.kind !== "view" && t.kind !== "materialized view",
      ),
    },
    ...(graph.provider.capabilities.views
      ? [
          {
            key: "views",
            label: "Views",
            icon: "view" as const,
            tables: tables.filter((t) => t.kind === "view"),
          },
        ]
      : []),
    ...(graph.provider.capabilities.materializedViews
      ? [
          {
            key: "materialized-views",
            label: "Materialized views",
            icon: "materializedView" as const,
            tables: tables.filter((t) => t.kind === "materialized view"),
          },
        ]
      : []),
  ];
  for (const section of sections) {
    if (
      ![
        "all",
        "table",
        "view",
        "materialized view",
        "column",
        "index",
        "constraint",
      ].includes(type)
    )
      continue;
    if (type === "view" && section.key !== "views") continue;
    if (type === "materialized view" && section.key !== "materialized-views")
      continue;
    if (type === "table" && section.key !== "database") continue;
    const sectionOpen = !closedSections.has(section.key);
    rows.push({
      key: section.key,
      label: section.label,
      level: 1,
      parent: null,
      icon: section.icon,
      expanded: sectionOpen,
      badge: String(section.tables.length),
      ...(section.key === "database"
        ? { selection: { kind: "database" as const } }
        : {}),
      toggle: () =>
        setClosedSections((current) => {
          const next = new Set(current);
          if (sectionOpen) next.add(section.key);
          else next.delete(section.key);
          return next;
        }),
    });
    if (!sectionOpen) continue;
    for (const group of tableGroups(section.tables, grouping)) {
      const groupKey = section.key + ":group:" + group.key;
      const hidden = hiddenGroups.has(group.key);
      const groupOpen = search
        ? !searchCollapsed.has(groupKey)
        : !closedSections.has(groupKey);
      if (grouping.enabled) {
        rows.push({
          key: groupKey,
          label: group.label,
          level: 2,
          parent: section.key,
          icon: "group",
          badge: String(group.tables.length),
          visibility: { hidden, toggle: () => onToggleGroup(group.key) },
          expanded: groupOpen,
          toggle: () => toggleFolder(groupKey, groupOpen),
        });
        if (!groupOpen) continue;
      }
      for (const table of group.tables) {
        const tableSelection: Selection = { kind: "table", tableId: table.id };
        const key = selectionKey(tableSelection);
        const open = search
          ? !searchCollapsed.has(table.id)
          : expanded.has(table.id) ||
            ("tableId" in selection &&
              selection.kind !== "table" &&
              selection.tableId === table.id);
        rows.push({
          key,
          label: displayTableName(table, grouping),
          tableName: table.name,
          tooltip: `${table.schema}.${table.name}`,
          level: grouping.enabled ? 3 : 2,
          parent: grouping.enabled ? groupKey : section.key,
          selection: tableSelection,
          icon:
            table.kind === "view"
              ? "view"
              : table.kind === "materialized view"
                ? "materializedView"
                : "table",
          expanded: open,
          toggle: () => {
            if (
              open &&
              "tableId" in selection &&
              selection.kind !== "table" &&
              selection.tableId === table.id
            )
              onSelect(tableSelection);
            toggle(table.id, open);
          },
          badge: "",
        });
        if (
          open &&
          (type === "all" ||
            type === "column" ||
            type === "table" ||
            type === "view" ||
            type === "materialized view")
        )
          for (const column of table.columns) {
            if (
              search &&
              !(table.schema + "." + table.name)
                .toLocaleLowerCase()
                .includes(search) &&
              !column.name.toLocaleLowerCase().includes(search)
            )
              continue;
            const selectedColumn: Selection = {
              kind: "column",
              tableId: table.id,
              column: column.name,
            };
            rows.push({
              key: selectionKey(selectedColumn),
              label: column.name,
              level: grouping.enabled ? 4 : 3,
              parent: key,
              selection: selectedColumn,
              columnKeys: {
                primaryKey: column.primaryKey,
                foreignKey: foreignKeyColumns(graph, table.id).includes(
                  column.name,
                ),
              },
              icon: column.primaryKey ? "primaryKey" : "column",
              tooltip: `${column.name} · ${column.type}${column.primaryKey ? " · Primary key" : ""}`,
            });
          }
        if (open) {
          const matchesTable = (table.schema + "." + table.name)
            .toLocaleLowerCase()
            .includes(search);
          const collections = [
            ...(graph.provider.capabilities.indexes &&
            (type === "all" ||
              type === "index" ||
              type === "table" ||
              type === "view" ||
              type === "materialized view")
              ? [
                  {
                    kind: "index" as const,
                    label: "Indexes",
                    items: table.indexes,
                  },
                ]
              : []),
            ...(graph.provider.capabilities.constraints.length &&
            (type === "all" ||
              type === "constraint" ||
              type === "table" ||
              type === "view" ||
              type === "materialized view")
              ? [
                  {
                    kind: "constraint" as const,
                    label: "Constraints",
                    items: table.constraints.filter((item) =>
                      graph.provider.capabilities.constraints.includes(
                        item.kind,
                      ),
                    ),
                  },
                ]
              : []),
          ];
          for (const collection of collections) {
            const items = collection.items.filter(
              (item) =>
                matchesTable || item.name.toLocaleLowerCase().includes(search),
            );
            if (!items.length) continue;
            const collectionKey = `${key}:${collection.kind}`;
            const collectionOpen = search
              ? !searchCollapsed.has(collectionKey)
              : expanded.has(collectionKey) ||
                (selection.kind === collection.kind &&
                  selection.tableId === table.id);
            rows.push({
              key: collectionKey,
              label: collection.label,
              level: grouping.enabled ? 4 : 3,
              parent: key,
              icon: collection.kind,
              badge: String(items.length),
              expanded: collectionOpen,
              toggle: () => {
                if (
                  collectionOpen &&
                  selection.kind === collection.kind &&
                  selection.tableId === table.id
                )
                  onSelect(tableSelection);
                toggle(collectionKey, collectionOpen);
              },
            });
            if (collectionOpen)
              for (const item of items) {
                const objectSelection: Selection = {
                  kind: collection.kind,
                  tableId: table.id,
                  objectId: item.id,
                };
                rows.push({
                  key: selectionKey(objectSelection),
                  label: item.name,
                  level: grouping.enabled ? 5 : 4,
                  parent: collectionKey,
                  icon: collection.kind,
                  selection: objectSelection,
                  tooltip: item.name,
                });
              }
          }
        }
      }
    }
  }
  function appendGroupedRows<T>(
    root: string,
    label: string,
    items: T[],
    name: (item: T) => string,
    row: (item: T) => TreeRow,
  ) {
    for (const group of namedGroups(items, grouping, name, label)) {
      const key = `${root}:group:${group.key}`;
      const children = group.items.map(row);
      const selected = children.some(
        (child) => child.key === selectionKey(selection),
      );
      const open = search
        ? !searchCollapsed.has(key)
        : selected || !closedSections.has(key);
      if (grouping.enabled) {
        rows.push({
          key,
          label: group.label,
          level: 2,
          parent: root,
          icon: "group",
          badge: String(children.length),
          expanded: open,
          toggle: () => {
            if (open && selected) onSelect({ kind: "database" });
            toggleFolder(key, open);
          },
        });
      }
      if (!grouping.enabled || open)
        rows.push(
          ...children.map((child) => ({
            ...child,
            level: grouping.enabled ? 3 : 2,
            parent: grouping.enabled ? key : root,
          })),
        );
    }
  }
  function owningName(object: {
    name: string;
    tableId: string | null;
  }): string {
    return (
      graph.tables.find((table) => table.id === object.tableId)?.name ??
      object.name
    );
  }
  for (const section of [
    {
      key: "users",
      label: "Users",
      icon: "user" as const,
      enabled: graph.provider.capabilities.users,
      items: graph.access.roles.filter(isDatabaseUser),
    },
    {
      key: "roles",
      label: "Roles",
      icon: "role" as const,
      enabled: graph.provider.capabilities.roles,
      items: graph.access.roles.filter(isDatabaseRole),
    },
  ]) {
    if (!section.enabled || (type !== "all" && type !== section.key)) continue;
    const items = section.items.filter((role) =>
      role.name.toLocaleLowerCase().includes(search),
    );
    const selectedInSection =
      selection.kind === "role" &&
      items.some((role) => role.id === selection.roleId);
    const open = search
      ? !searchCollapsed.has(section.key)
      : selectedInSection || !closedSections.has(section.key);
    rows.push({
      key: section.key,
      label: section.label,
      level: 1,
      parent: null,
      icon: section.icon,
      badge: String(items.length),
      expanded: open,
      toggle: () => {
        if (open && selectedInSection) onSelect({ kind: "database" });
        toggleFolder(section.key, open);
      },
    });
    if (open)
      appendGroupedRows(
        section.key,
        section.label,
        items,
        (role) => role.name,
        (role) => ({
          key: selectionKey({ kind: "role", roleId: role.id }),
          label: displayObjectName(role.name, grouping),
          level: 2,
          parent: section.key,
          icon: section.icon,
          selection: { kind: "role", roleId: role.id },
          tooltip: isDatabaseRole(role)
            ? "Role"
            : role.canLogin === false
              ? "Locked account"
              : "User account",
        }),
      );
  }
  if (
    graph.provider.capabilities.permissions &&
    (type === "all" || type === "permissions")
  ) {
    const items = graph.access.objects.filter((object) =>
      (object.name + " " + object.kind).toLocaleLowerCase().includes(search),
    );
    const open = search
      ? !searchCollapsed.has("permissions")
      : selection.kind === "permission" || !closedSections.has("permissions");
    rows.push({
      key: "permissions",
      label: "Permissions",
      level: 1,
      parent: null,
      icon: "permission",
      selection: { kind: "permissions" },
      badge: String(items.length),
      expanded: open,
      toggle: () => {
        if (open && selection.kind === "permission")
          onSelect({ kind: "database" });
        toggleFolder("permissions", open);
      },
    });
    if (open)
      appendGroupedRows(
        "permissions",
        "Permissions",
        items,
        owningName,
        (object) => ({
          key: selectionKey({ kind: "permission", objectId: object.id }),
          label: object.tableId
            ? (() => {
                const relation = graph.tables.find(
                  (table) => table.id === object.tableId,
                );
                return relation
                  ? displayTableName(relation, grouping) +
                      (object.column ? "." + object.column : "")
                  : object.name;
              })()
            : displayObjectName(object.name, grouping),
          level: 2,
          parent: "permissions",
          icon: "permission",
          selection: { kind: "permission", objectId: object.id },
          tooltip: [object.kind, object.schema, object.name]
            .filter(Boolean)
            .join(" · "),
        }),
      );
  }
  for (const kind of graph.provider.capabilities.objects) {
    if (type !== "all" && type !== kind) continue;
    const items = graph.objects.filter(
      (object) =>
        object.kind === kind &&
        (!schema || object.schema === schema) &&
        (object.schema + "." + object.identity)
          .toLocaleLowerCase()
          .includes(search),
    );
    const root = "objects:" + kind;
    const selectedInSection =
      selection.kind === "object" &&
      items.some((object) => object.id === selection.objectId);
    const open = search
      ? !searchCollapsed.has(root)
      : selectedInSection || expanded.has(root);
    rows.push({
      key: root,
      label: OBJECT_LABELS[kind],
      level: 1,
      parent: null,
      icon: kind,
      expanded: open,
      badge: String(items.length),
      toggle: () => {
        if (open && selectedInSection) onSelect({ kind: "database" });
        toggle(root, open);
      },
    });
    if (open)
      appendGroupedRows(
        root,
        OBJECT_LABELS[kind],
        items,
        owningName,
        (object) => ({
          key: selectionKey({ kind: "object", objectId: object.id }),
          label: displayObjectName(object.identity, grouping),
          level: 2,
          parent: root,
          icon: kind,
          selection: { kind: "object", objectId: object.id },
          tooltip: object.schema + "." + object.identity,
        }),
      );
  }
  const active = selectionKey(selection);
  const focusedKey = rows.some((r) => r.key === focus)
    ? focus
    : rows.some((r) => r.key === active)
      ? active
      : (rows[0]?.key ?? "database");
  function focusRow(key: string) {
    setFocus(key);
    refs.current.get(key)?.focus();
  }
  function keyboard(
    event: KeyboardEvent<HTMLDivElement>,
    row: TreeRow,
    index: number,
  ) {
    let target: TreeRow | undefined;
    switch (event.key) {
      case "ArrowDown":
        target = rows[index + 1];
        break;
      case "ArrowUp":
        target = rows[index - 1];
        break;
      case "Home":
        target = rows[0];
        break;
      case "End":
        target = rows[rows.length - 1];
        break;
      case "ArrowRight":
        if (row.expanded === false) row.toggle?.();
        else if (rows[index + 1]?.parent === row.key) target = rows[index + 1];
        break;
      case "ArrowLeft":
        if (row.expanded) row.toggle?.();
        else target = rows.find((r) => r.key === row.parent);
        break;
      case "Enter":
      case " ":
        if (row.selection) onSelect(row.selection);
        else row.toggle?.();
        break;
      default:
        return;
    }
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
              {row.columnKeys ? (
                <ColumnKeyIcons {...row.columnKeys} />
              ) : row.selection?.kind === "table" && onOpenTable ? (
                <button
                  type="button"
                  className="editor-icon-action tree-table-open"
                  aria-label={`Open ${row.tableName ?? row.label} table tab`}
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
              ) : (
                <SchemaIcon kind={row.icon} />
              )}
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
