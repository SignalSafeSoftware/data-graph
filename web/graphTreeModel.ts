import type { AccessObject, DatabaseRole } from "../shared/contracts/access.js";
import type { CatalogObject, Table } from "../shared/contracts/catalog.js";
import type { DatabaseGraph } from "../shared/contracts/graph.js";
import { OBJECT_LABELS } from "./catalog.js";
import { foreignKeyColumns } from "./columnKeys.js";
import { isDatabaseRole, isDatabaseUser } from "./access.js";
import {
  tableGroups,
  displayTableName,
  namedGroups,
  displayObjectName,
} from "./grouping.js";
import type { Grouping, TableGroup } from "./grouping.js";
import { selectionKey } from "./selection.js";
import type { Selection } from "./selection.js";
import type { SchemaIconKind } from "./SchemaIcon.js";
export interface TreeRow {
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

interface TreeContext {
  graph: DatabaseGraph;
  grouping: Grouping;
  hiddenGroups: ReadonlySet<string>;
  onToggleGroup: (key: string) => void;
  schema: string;
  selection: Selection;
  onSelect: (selection: Selection) => void;
  search: string;
  type: string;
  closedSections: ReadonlySet<string>;
  expanded: ReadonlySet<string>;
  searchCollapsed: ReadonlySet<string>;
  toggle: (id: string, open: boolean) => void;
  toggleFolder: (id: string, open: boolean) => void;
  toggleSection: (id: string, open: boolean) => void;
}
interface TableSection {
  key: string;
  label: string;
  icon: SchemaIconKind;
  tables: Table[];
}
interface TableCollection {
  kind: "index" | "constraint";
  label: string;
  items: { id: string; name: string }[];
}
const relationTypes = new Set([
  "all",
  "table",
  "view",
  "materialized view",
  "column",
  "index",
  "constraint",
]);
function matchesTableType(table: Table, type: string) {
  if (!relationTypes.has(type)) return false;
  if (type === "table")
    return table.kind !== "view" && table.kind !== "materialized view";
  if (type === "view" || type === "materialized view")
    return table.kind === type;
  return true;
}
function matchesTableSearch(
  table: Table,
  graph: DatabaseGraph,
  search: string,
) {
  return (
    (table.schema + "." + table.name).toLocaleLowerCase().includes(search) ||
    table.columns.some((column) =>
      column.name.toLocaleLowerCase().includes(search),
    ) ||
    (graph.provider.capabilities.indexes &&
      table.indexes.some((index) =>
        index.name.toLocaleLowerCase().includes(search),
      )) ||
    table.constraints.some(
      (constraint) =>
        graph.provider.capabilities.constraints.includes(constraint.kind) &&
        constraint.name.toLocaleLowerCase().includes(search),
    )
  );
}
function showsTableSection(key: string, type: string) {
  if (!relationTypes.has(type)) return false;
  if (type === "view") return key === "views";
  if (type === "materialized view") return key === "materialized-views";
  return type !== "table" || key === "database";
}
function tableIcon(table: Table): SchemaIconKind {
  if (table.kind === "view") return "view";
  return table.kind === "materialized view" ? "materializedView" : "table";
}
function tableCollections(table: Table, graph: DatabaseGraph, type: string) {
  const collections: TableCollection[] = [];
  const general = ["all", "table", "view", "materialized view"].includes(type);
  if (graph.provider.capabilities.indexes && (general || type === "index"))
    collections.push({ kind: "index", label: "Indexes", items: table.indexes });
  if (
    graph.provider.capabilities.constraints.length &&
    (general || type === "constraint")
  )
    collections.push({
      kind: "constraint",
      label: "Constraints",
      items: table.constraints.filter((item) =>
        graph.provider.capabilities.constraints.includes(item.kind),
      ),
    });
  return collections;
}
function roleTooltip(role: DatabaseRole) {
  if (isDatabaseRole(role)) return "Role";
  return role.canLogin === false ? "Locked account" : "User account";
}
/** Build visible rows independently from the tree's keyboard and focus controls. */
class TreeRows {
  private readonly rows: TreeRow[] = [];
  constructor(private readonly context: Readonly<TreeContext>) {}
  build() {
    this.appendTableSections();
    this.appendPrincipalSection(
      "users",
      "Users",
      "user",
      this.context.graph.provider.capabilities.users,
      isDatabaseUser,
    );
    this.appendPrincipalSection(
      "roles",
      "Roles",
      "role",
      this.context.graph.provider.capabilities.roles,
      isDatabaseRole,
    );
    this.appendPermissions();
    for (const kind of this.context.graph.provider.capabilities.objects)
      this.appendObjects(kind);
    return this.rows;
  }
  private appendTableSections() {
    const { graph, type, schema, search } = this.context;
    const tables = graph.tables.filter(
      (table) =>
        matchesTableType(table, type) &&
        (!schema || table.schema === schema) &&
        matchesTableSearch(table, graph, search),
    );
    const sections: TableSection[] = [
      {
        key: "database",
        label: "Tables",
        icon: "database",
        tables: tables.filter(
          (table) =>
            table.kind !== "view" && table.kind !== "materialized view",
        ),
      },
    ];
    if (graph.provider.capabilities.views)
      sections.push({
        key: "views",
        label: "Views",
        icon: "view",
        tables: tables.filter((table) => table.kind === "view"),
      });
    if (graph.provider.capabilities.materializedViews)
      sections.push({
        key: "materialized-views",
        label: "Materialized views",
        icon: "materializedView",
        tables: tables.filter((table) => table.kind === "materialized view"),
      });
    for (const section of sections)
      if (showsTableSection(section.key, type))
        this.appendTableSection(section);
  }
  private appendTableSection(section: TableSection) {
    const { grouping, closedSections, toggleSection } = this.context;
    const open = !closedSections.has(section.key);
    this.rows.push({
      key: section.key,
      label: section.label,
      level: 1,
      parent: null,
      icon: section.icon,
      expanded: open,
      badge: String(section.tables.length),
      ...(section.key === "database"
        ? { selection: { kind: "database" as const } }
        : {}),
      toggle: () => toggleSection(section.key, open),
    });
    if (!open) return;
    for (const group of tableGroups(section.tables, grouping))
      this.appendTableGroup(section, group);
  }
  private appendTableGroup(section: TableSection, group: TableGroup) {
    const {
      grouping,
      hiddenGroups,
      onToggleGroup,
      search,
      searchCollapsed,
      closedSections,
      toggleFolder,
    } = this.context;
    const key = section.key + ":group:" + group.key;
    const open = search ? !searchCollapsed.has(key) : !closedSections.has(key);
    if (grouping.enabled) {
      this.rows.push({
        key,
        label: group.label,
        level: 2,
        parent: section.key,
        icon: "group",
        badge: String(group.tables.length),
        visibility: {
          hidden: hiddenGroups.has(group.key),
          toggle: () => onToggleGroup(group.key),
        },
        expanded: open,
        toggle: () => toggleFolder(key, open),
      });
      if (!open) return;
    }
    for (const table of group.tables)
      this.appendTable(table, grouping.enabled ? key : section.key);
  }
  private tableOpen(table: Table) {
    const { search, searchCollapsed, expanded, selection } = this.context;
    if (search) return !searchCollapsed.has(table.id);
    return (
      expanded.has(table.id) ||
      ("tableId" in selection &&
        selection.kind !== "table" &&
        selection.tableId === table.id)
    );
  }
  private appendTable(table: Table, parent: string) {
    const { grouping, selection, onSelect, toggle } = this.context;
    const tableSelection: Selection = { kind: "table", tableId: table.id };
    const key = selectionKey(tableSelection),
      open = this.tableOpen(table);
    this.rows.push({
      key,
      label: displayTableName(table, grouping),
      tableName: table.name,
      tooltip: `${table.schema}.${table.name}`,
      level: grouping.enabled ? 3 : 2,
      parent,
      selection: tableSelection,
      icon: tableIcon(table),
      expanded: open,
      badge: "",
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
    });
    if (!open) return;
    this.appendColumns(table, key);
    for (const collection of tableCollections(
      table,
      this.context.graph,
      this.context.type,
    ))
      this.appendCollection(table, key, collection);
  }
  private appendColumns(table: Table, parent: string) {
    const { graph, grouping, type, search } = this.context;
    if (!["all", "column", "table", "view", "materialized view"].includes(type))
      return;
    const matchesTable = (table.schema + "." + table.name)
      .toLocaleLowerCase()
      .includes(search);
    for (const column of table.columns) {
      if (
        search &&
        !matchesTable &&
        !column.name.toLocaleLowerCase().includes(search)
      )
        continue;
      const selection: Selection = {
        kind: "column",
        tableId: table.id,
        column: column.name,
      };
      this.rows.push({
        key: selectionKey(selection),
        label: column.name,
        level: grouping.enabled ? 4 : 3,
        parent,
        selection,
        columnKeys: {
          primaryKey: column.primaryKey,
          foreignKey: foreignKeyColumns(graph, table.id).includes(column.name),
        },
        icon: column.primaryKey ? "primaryKey" : "column",
        tooltip: `${column.name} · ${column.type}${column.primaryKey ? " · Primary key" : ""}`,
      });
    }
  }
  private appendCollection(
    table: Table,
    parent: string,
    collection: TableCollection,
  ) {
    const {
      grouping,
      selection,
      search,
      searchCollapsed,
      expanded,
      onSelect,
      toggle,
    } = this.context;
    const matchesTable = (table.schema + "." + table.name)
      .toLocaleLowerCase()
      .includes(search);
    const items = collection.items.filter(
      (item) => matchesTable || item.name.toLocaleLowerCase().includes(search),
    );
    if (!items.length) return;
    const key = `${parent}:${collection.kind}`;
    const selected =
      selection.kind === collection.kind && selection.tableId === table.id;
    const open = search
      ? !searchCollapsed.has(key)
      : expanded.has(key) || selected;
    this.rows.push({
      key,
      label: collection.label,
      level: grouping.enabled ? 4 : 3,
      parent,
      icon: collection.kind,
      badge: String(items.length),
      expanded: open,
      toggle: () => {
        if (open && selected) onSelect({ kind: "table", tableId: table.id });
        toggle(key, open);
      },
    });
    if (!open) return;
    for (const item of items) {
      const selection: Selection = {
        kind: collection.kind,
        tableId: table.id,
        objectId: item.id,
      };
      this.rows.push({
        key: selectionKey(selection),
        label: item.name,
        level: grouping.enabled ? 5 : 4,
        parent: key,
        icon: collection.kind,
        selection,
        tooltip: item.name,
      });
    }
  }
  private appendGroupedRows<T>(
    root: string,
    label: string,
    items: T[],
    name: (item: T) => string,
    row: (item: T) => TreeRow,
  ) {
    const {
      grouping,
      selection,
      search,
      searchCollapsed,
      closedSections,
      onSelect,
      toggleFolder,
    } = this.context;
    for (const group of namedGroups(items, grouping, name, label)) {
      const key = `${root}:group:${group.key}`,
        children = group.items.map(row);
      const selected = children.some(
        (child) => child.key === selectionKey(selection),
      );
      const open = search
        ? !searchCollapsed.has(key)
        : selected || !closedSections.has(key);
      if (grouping.enabled)
        this.rows.push({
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
      if (!grouping.enabled || open)
        this.rows.push(
          ...children.map((child) => ({
            ...child,
            level: grouping.enabled ? 3 : 2,
            parent: grouping.enabled ? key : root,
          })),
        );
    }
  }
  private appendPrincipalSection(
    key: string,
    label: string,
    icon: SchemaIconKind,
    enabled: boolean,
    matchesRole: (role: DatabaseRole) => boolean,
  ) {
    const {
      graph,
      type,
      search,
      selection,
      searchCollapsed,
      closedSections,
      onSelect,
      toggleFolder,
      grouping,
    } = this.context;
    if (!enabled || (type !== "all" && type !== key)) return;
    const items = graph.access.roles
      .filter(matchesRole)
      .filter((role) => role.name.toLocaleLowerCase().includes(search));
    const selected =
      selection.kind === "role" &&
      items.some((role) => role.id === selection.roleId);
    const open = search
      ? !searchCollapsed.has(key)
      : selected || !closedSections.has(key);
    this.rows.push({
      key,
      label,
      level: 1,
      parent: null,
      icon,
      badge: String(items.length),
      expanded: open,
      toggle: () => {
        if (open && selected) onSelect({ kind: "database" });
        toggleFolder(key, open);
      },
    });
    if (!open) return;
    this.appendGroupedRows(
      key,
      label,
      items,
      (role) => role.name,
      (role) => ({
        key: selectionKey({ kind: "role", roleId: role.id }),
        label: displayObjectName(role.name, grouping),
        level: 2,
        parent: key,
        icon,
        selection: { kind: "role", roleId: role.id },
        tooltip: roleTooltip(role),
      }),
    );
  }
  private owningName(object: { name: string; tableId: string | null }) {
    return (
      this.context.graph.tables.find((table) => table.id === object.tableId)
        ?.name ?? object.name
    );
  }
  private permissionLabel(object: AccessObject) {
    const { graph, grouping } = this.context;
    if (!object.tableId) return displayObjectName(object.name, grouping);
    const relation = graph.tables.find((table) => table.id === object.tableId);
    if (!relation) return object.name;
    return (
      displayTableName(relation, grouping) +
      (object.column ? "." + object.column : "")
    );
  }
  private appendPermissions() {
    const {
      graph,
      type,
      search,
      searchCollapsed,
      selection,
      closedSections,
      onSelect,
      toggleFolder,
    } = this.context;
    if (
      !graph.provider.capabilities.permissions ||
      (type !== "all" && type !== "permissions")
    )
      return;
    const items = graph.access.objects.filter((object) =>
      (object.name + " " + object.kind).toLocaleLowerCase().includes(search),
    );
    const open = search
      ? !searchCollapsed.has("permissions")
      : selection.kind === "permission" || !closedSections.has("permissions");
    this.rows.push({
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
    if (!open) return;
    this.appendGroupedRows(
      "permissions",
      "Permissions",
      items,
      (object) => this.owningName(object),
      (object) => ({
        key: selectionKey({ kind: "permission", objectId: object.id }),
        label: this.permissionLabel(object),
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
  private appendObjects(kind: CatalogObject["kind"]) {
    const {
      graph,
      type,
      schema,
      search,
      selection,
      searchCollapsed,
      expanded,
      onSelect,
      toggle,
      grouping,
    } = this.context;
    if (type !== "all" && type !== kind) return;
    const items = graph.objects.filter(
      (object) =>
        object.kind === kind &&
        (!schema || object.schema === schema) &&
        (object.schema + "." + object.identity)
          .toLocaleLowerCase()
          .includes(search),
    );
    const key = "objects:" + kind;
    const selected =
      selection.kind === "object" &&
      items.some((object) => object.id === selection.objectId);
    const open = search
      ? !searchCollapsed.has(key)
      : selected || expanded.has(key);
    this.rows.push({
      key,
      label: OBJECT_LABELS[kind],
      level: 1,
      parent: null,
      icon: kind,
      expanded: open,
      badge: String(items.length),
      toggle: () => {
        if (open && selected) onSelect({ kind: "database" });
        toggle(key, open);
      },
    });
    if (!open) return;
    this.appendGroupedRows(
      key,
      OBJECT_LABELS[kind],
      items,
      (object) => this.owningName(object),
      (object) => ({
        key: selectionKey({ kind: "object", objectId: object.id }),
        label: displayObjectName(object.identity, grouping),
        level: 2,
        parent: key,
        icon: kind,
        selection: { kind: "object", objectId: object.id },
        tooltip: object.schema + "." + object.identity,
      }),
    );
  }
}
export function databaseTreeRows(context: Readonly<TreeContext>) {
  return new TreeRows(context).build();
}
export function focusedTreeKey(rows: TreeRow[], focus: string, active: string) {
  if (rows.some((row) => row.key === focus)) return focus;
  if (rows.some((row) => row.key === active)) return active;
  return rows[0]?.key ?? "database";
}
export function treeKeyboardTarget(
  key: string,
  row: TreeRow,
  index: number,
  rows: TreeRow[],
) {
  switch (key) {
    case "ArrowDown":
      return rows[index + 1];
    case "ArrowUp":
      return rows[index - 1];
    case "Home":
      return rows[0];
    case "End":
      return rows.at(-1);
    case "ArrowRight":
      if (row.expanded === false) row.toggle?.();
      else if (rows[index + 1]?.parent === row.key) return rows[index + 1];
      return undefined;
    case "ArrowLeft":
      if (row.expanded) row.toggle?.();
      else return rows.find((item) => item.key === row.parent);
      return undefined;
    default:
      return undefined;
  }
}
