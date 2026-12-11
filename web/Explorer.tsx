import { resolveTableTabs } from "./tableTabs.js";
import type { OpenTableTab } from "./tableTabs.js";
import { FocusedDiagramView } from "./FocusedDiagramView.js";
import { referencedRowKey } from "./foreignKeyNavigation.js";
import { SqlView } from "./SqlView.js";
import { TableTab } from "./TableTab.js";
import type { QueryClient } from "@tanstack/react-query";
import { canvasBounds } from "./canvasPacking.js";
import { isDatabaseUser } from "./access.js";
import { AccessCanvas } from "./AccessCanvas.js";
import type { AccessCanvasActions } from "./AccessCanvas.js";
import { useWorkspaceLibrary } from "./useWorkspaceLibrary.js";
import { connectionKey, workspaceStateSchema } from "./workspaces.js";
import type {
  AccessCanvasState,
  WorkspaceState,
  TreeState,
} from "./workspaces.js";
import { pushHistory, stepHistory } from "./history.js";
import type { NavigationHistory } from "./history.js";
import { focusTableIds, relationKey, selectionLabel } from "./catalog.js";
import { ExplorerTools, TOOL_NAMES } from "./ExplorerTools.js";
import type { Tool } from "./ExplorerTools.js";
import {
  downloadFile,
  diagramSvg,
  diagramPdf,
  schemaSql,
  schemaMarkdown,
} from "./exports.js";
import fontUrl from "@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff?url";
import {
  EditorSubmenu,
  useEditorSubmenus,
} from "@signalsafe/content-editor-react/EditorSubmenu";
import { foreignKeyColumns } from "./columnKeys.js";
import { EditorMenuChoice } from "@signalsafe/content-editor-react/EditorMenuChoice";
import { Dropdown, Modal } from "react-bootstrap";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useNodesState,
  useReactFlow,
} from "@xyflow/react";
import type { NodeChangeset } from "@xyflow/react";
import { EditorCommandBar } from "@signalsafe/content-editor-react/EditorCommandBar";
import { EditorSidebarLayout } from "@signalsafe/content-editor-react/EditorSidebarLayout";
import { EditorTabs } from "@signalsafe/content-editor-react/EditorTabs";
import { EditorCanvasToolbar } from "@signalsafe/content-editor-react/EditorCanvasToolbar";
import { EditorStatusBar } from "@signalsafe/content-editor-react/EditorStatusBar";
import type { DatabaseGraph, Table } from "../shared/contracts.js";
import { EditorActionIcon } from "@signalsafe/content-editor-react/EditorActionIcon";
import {
  defaultGrouping,
  groupingStorageKey,
  loadGrouping,
  saveGrouping,
  tableGroups,
  tableGroupColors,
  hiddenGroupTableIds,
  displayTableName,
  displayTablePath,
} from "./grouping.js";
import type { Grouping } from "./grouping.js";
import { DatabaseTree } from "./DatabaseTree.js";
import { DatabaseProperties } from "./Properties.js";
import { SettingsView, SourceView } from "./EditorViews.js";
import { THEMES, useAppearance } from "./Appearance.js";
import { RelationshipEdge } from "./RelationshipEdge.js";
import { CanvasGroups } from "./CanvasGroups.js";
import { TableCard } from "./TableCard.js";
import {
  createEdges,
  createNodes,
  filterCatalog,
  groupBounds,
  separateCanvasGroups,
  visibleTables,
} from "./graph.js";
import type { GroupOrientation, TableNode } from "./graph.js";
import { resolveSelection, selectionKey } from "./selection.js";
import type { Selection } from "./selection.js";
const nodeTypes = { table: TableCard };
const edgeTypes = { relationship: RelationshipEdge };
interface Props {
  queryClient: QueryClient;
  graph: DatabaseGraph;
  busy: boolean;
  error: string;
  onRefresh: () => void;
  onLogout: () => void;
  onChangeDatabase: () => void;
}
function selectionBreadcrumbLabel(
  graph: DatabaseGraph,
  selection: Selection,
  table: Table | undefined,
): string | undefined {
  switch (selection.kind) {
    case "column":
      return selection.column;
    case "index":
      return (
        table?.indexes.find((item) => item.id === selection.objectId)?.name ??
        selection.kind
      );
    case "constraint":
      return (
        table?.constraints.find((item) => item.id === selection.objectId)
          ?.name ?? selection.kind
      );
    case "object":
      return selectionLabel(graph, selection);
    case "role":
      return (
        graph.access.roles.find((role) => role.id === selection.roleId)?.name ??
        "Role"
      );
    case "permission":
      return (
        graph.access.objects.find((object) => object.id === selection.objectId)
          ?.name ?? "Permissions"
      );
    case "permissions":
      return "Permissions";
    default:
      return undefined;
  }
}
function selectionBreadcrumb(
  graph: DatabaseGraph,
  selection: Selection,
  table: Table | undefined,
) {
  const label = selectionBreadcrumbLabel(graph, selection, table);
  return label === undefined ? [] : [{ id: selectionKey(selection), label }];
}
function Workspace({
  queryClient,
  graph: catalog,
  busy,
  error,
  onRefresh,
  onLogout,
  onChangeDatabase,
}: Readonly<Props>) {
  const identity = connectionKey(catalog.connection);
  const { library, storageError, update } = useWorkspaceLibrary();
  const [initialState] = useState(
    () =>
      library.workspaces.find(
        (workspace) => workspace.id === "auto:" + identity,
      )?.state,
  );
  const [canvasMode, setCanvasMode] = useState<"relations" | "access">(
    initialState?.canvasMode ?? "relations",
  );
  const [accessState, setAccessState] = useState<AccessCanvasState>(
    initialState?.accessCanvas ?? { positions: [] },
  );
  const [onlyActiveAccessPaths, setOnlyActiveAccessPaths] = useState(
    initialState?.onlyActiveAccessPaths ?? false,
  );
  const [onlyUserAccessPaths, setOnlyUserAccessPaths] = useState(
    initialState?.onlyUserAccessPaths ?? false,
  );
  const [accessUserId, setAccessUserId] = useState(
    initialState?.accessUserId ??
      (initialState?.selection.kind === "role"
        ? initialState.selection.roleId
        : ""),
  );
  const accessUser = catalog.access.roles.find(
    (role) => role.id === accessUserId && isDatabaseUser(role),
  );
  const accessActions = useRef<AccessCanvasActions | null>(null);
  const registerAccessActions = useCallback(
    (actions: AccessCanvasActions | null) => {
      accessActions.current = actions;
    },
    [],
  );
  const [notice, setNotice] = useState("");
  const [focusedTableGroup, setFocusedTableGroup] = useState<string | null>(
    null,
  );
  const [exporting, setExporting] = useState(false);
  const [tool, setTool] = useState<Tool>("Dependencies");
  const [revision, setRevision] = useState(0);
  const [treeState, setTreeState] = useState<TreeState>(
    initialState?.tree ?? {
      query: "",
      closedSections: ["users", "roles", "permissions"],
      expanded: [],
      searchCollapsed: [],
      type: "all",
    },
  );
  const rememberTree = useCallback(
    (state: TreeState) => setTreeState(state),
    [],
  );
  const pendingPositions = useRef(initialState?.positions);
  const appliedView = useRef(-1);
  const [viewIntent, setViewIntent] = useState(
    initialState ? { id: 0, viewport: initialState.viewport } : null,
  );
  const [viewport, setViewport] = useState(
    initialState?.viewport ?? { x: 0, y: 0, zoom: 1 },
  );
  const [focusKeys, setFocusKeys] = useState<string[]>(
    initialState?.focusKeys ?? [],
  );
  const [focusNeighbors, setFocusNeighbors] = useState(
    initialState?.focusNeighbors ?? false,
  );
  const [showAuxiliary, setShowAuxiliary] = useState(
    initialState?.showAuxiliary ?? false,
  );
  const graph = useMemo(
    () => filterCatalog(catalog, showAuxiliary),
    [catalog, showAuxiliary],
  );
  const groupingKey = groupingStorageKey(catalog.connection);
  const [grouping, setGrouping] = useState<Grouping>(
    () =>
      initialState?.grouping ??
      loadGrouping(groupingKey, filterCatalog(catalog, false).tables),
  );
  const [hiddenGroups, setHiddenGroups] = useState<ReadonlySet<string>>(
    new Set(initialState?.hiddenGroups),
  );
  const hiddenIds = useMemo(
    () => hiddenGroupTableIds(graph.tables, grouping, hiddenGroups),
    [graph.tables, grouping, hiddenGroups],
  );
  const appearance = useAppearance();
  const layoutSubmenus = useEditorSubmenus();
  const [tab, setTab] = useState<string>("Canvas");
  const [showFocusedDiagrams, setShowFocusedDiagrams] = useState(false);
  const [openedTables, setOpenedTables] = useState<OpenTableTab[]>([]);
  const [history, setHistory] = useState<NavigationHistory>({
    entries: [initialState?.selection ?? { kind: "database" }],
    index: 0,
  });
  const selection = useMemo<Selection>(
    () => history.entries[history.index] ?? { kind: "database" },
    [history],
  );
  const setSelection = useCallback(
    (next: Selection | ((previous: Selection) => Selection)) =>
      setHistory((current) =>
        pushHistory(
          current,
          typeof next === "function"
            ? next(current.entries[current.index] ?? { kind: "database" })
            : next,
        ),
      ),
    [],
  );
  const [schema, setSchema] = useState(initialState?.schema ?? "");
  const [neighbors, setNeighbors] = useState(initialState?.neighbors ?? false);
  const [grid, setGrid] = useState(initialState?.grid ?? true);
  const [minimap, setMinimap] = useState(initialState?.minimap ?? true);
  const [controlsTarget, setControlsTarget] = useState<HTMLSpanElement | null>(
    null,
  );
  const [groupOrientation, setGroupOrientation] = useState<GroupOrientation>(
    initialState?.groupOrientation ?? "grid",
  );
  const [layoutVersion, setLayoutVersion] = useState(0);
  const [nodes, setNodes, onNodesChange] = useNodesState<TableNode>([]);
  const flow = useReactFlow<TableNode>();
  const tabId = useId();
  const current = useMemo(
    () => resolveSelection(graph, selection),
    [graph, selection],
  );
  const selectedTableId = "tableId" in current ? current.tableId : null;
  const selectedColumn = current.kind === "column" ? current.column : null;
  const table = graph.tables.find((t) => t.id === selectedTableId);
  const neighborId = neighbors ? selectedTableId : null;
  const focusIds = useMemo(
    () =>
      focusKeys.length ? focusTableIds(graph, focusKeys, focusNeighbors) : null,
    [graph, focusKeys, focusNeighbors],
  );
  const tables = useMemo(
    () =>
      visibleTables(graph, schema, neighborId, neighbors).filter(
        (table) => !focusIds || focusIds.has(table.id),
      ),
    [graph, schema, neighborId, neighbors, focusIds],
  );
  const shownTables = useMemo(
    () => tables.filter((table) => !hiddenIds.has(table.id)),
    [tables, hiddenIds],
  );
  const edges = useMemo(() => {
    const edges = createEdges(graph, shownTables, selectedTableId, nodes);
    if (!focusedTableGroup) return edges;
    const ids = new Set(
      tableGroups(graph.tables, grouping)
        .find((group) => group.key === focusedTableGroup)
        ?.tables.map((table) => table.id) ?? [],
    );
    return edges.filter((edge) => ids.has(edge.source) || ids.has(edge.target));
  }, [graph, shownTables, selectedTableId, nodes, focusedTableGroup, grouping]);
  const choose = useCallback(
    (next: Selection) => {
      setSelection(next);
      if (
        next.kind === "role" &&
        graph.access.roles.some(
          (role) => role.id === next.roleId && isDatabaseUser(role),
        )
      )
        setAccessUserId(next.roleId);
      if (
        ["role", "permission", "permissions", "users", "roles"].includes(
          next.kind,
        )
      )
        setCanvasMode("access");
      else if ("tableId" in next || next.kind === "database")
        setCanvasMode("relations");
      if (!("tableId" in next)) {
        setNeighbors(false);
        return;
      }
      const target = graph.tables.find((t) => t.id === next.tableId);
      const targetGroup = tableGroups(graph.tables, grouping).find((group) =>
        group.tables.some((table) => table.id === next.tableId),
      );
      if (targetGroup)
        setHiddenGroups((current) => {
          if (!current.has(targetGroup.key)) return current;
          const updated = new Set(current);
          updated.delete(targetGroup.key);
          return updated;
        });
      if (target && schema && target.schema !== schema) setSchema("");
      if (target && focusIds && !focusIds.has(target.id))
        setFocusKeys((keys) => [
          ...keys,
          relationKey(target.schema, target.name),
        ]);
      if (tab === "Canvas")
        requestAnimationFrame(() => {
          void flow.fitView({
            nodes: [{ id: next.tableId }],
            padding: "20%",
            maxZoom: 1,
            duration: 200,
          });
        });
    },
    [flow, graph, schema, tab, grouping, focusIds, setSelection],
  );
  const chooseColumn = useCallback(
    (tableId: string, column: string) =>
      setSelection({ kind: "column", tableId, column }),
    [setSelection],
  );
  const toggleGroup = useCallback(
    (key: string) => {
      const hiding = !hiddenGroups.has(key);
      setHiddenGroups((current) => {
        const next = new Set(current);
        if (hiding) next.add(key);
        else next.delete(key);
        return next;
      });
      if (
        hiding &&
        selectedTableId &&
        tableGroups(graph.tables, grouping)
          .find((group) => group.key === key)
          ?.tables.some((table) => table.id === selectedTableId)
      ) {
        setSelection({ kind: "database" });
        setNeighbors(false);
      }
    },
    [hiddenGroups, selectedTableId, graph.tables, grouping, setSelection],
  );
  const availableGroups = useMemo(
    () => tableGroups(graph.tables, grouping),
    [graph.tables, grouping],
  );
  const availableGroupKeys = [
    ...availableGroups.map((group) => group.key),
    ...(canvasMode === "access" ? ["access:principals", "access:scope"] : []),
  ];
  const collapsedGroupCount = availableGroupKeys.filter((key) =>
    hiddenGroups.has(key),
  ).length;
  const expandAllGroups = () => setHiddenGroups(new Set());
  const collapseAllGroups = () => {
    setHiddenGroups(new Set(availableGroupKeys));
    setSelection({ kind: "database" });
    setNeighbors(false);
  };
  const layoutNodes = useMemo(
    () => createNodes(tables, graph, grouping, groupOrientation, hiddenGroups),
    [tables, graph, grouping, groupOrientation, hiddenGroups],
  );
  const decorate = useCallback(
    (next: TableNode[]) =>
      next.map((node) => ({
        ...node,
        selected: node.id === selectedTableId,
        hidden: hiddenIds.has(node.id),
        data: {
          ...node.data,
          layoutKey: JSON.stringify([
            node.data.layoutKey,
            focusKeys,
            focusNeighbors,
          ]),
          showIndexes: graph.provider.capabilities.indexes,
          foreignKeyColumns: foreignKeyColumns(graph, node.id),
          displayName: displayTableName(node.data.table, grouping),
          groupColors: tableGroupColors(node.data.table.name, grouping),
          onSelectColumn: chooseColumn,
          selectedColumn: node.id === selectedTableId ? selectedColumn : null,
        },
      })),
    [
      chooseColumn,
      selectedTableId,
      selectedColumn,
      hiddenIds,
      grouping,
      graph,
      focusKeys,
      focusNeighbors,
    ],
  );
  useEffect(() => {
    const next = decorate(layoutNodes);
    const positions = pendingPositions.current;
    pendingPositions.current = undefined;
    setNodes((previous) =>
      next.map((node) => {
        const old = previous.find((p) => p.id === node.id);
        const restored = positions?.find(
          (position) =>
            position.key ===
            relationKey(node.data.table.schema, node.data.table.name),
        );
        if (restored)
          return { ...node, position: { x: restored.x, y: restored.y } };
        return old && old.data.layoutKey === node.data.layoutKey
          ? { ...old, ...node, position: old.position }
          : node;
      }),
    );
  }, [layoutNodes, decorate, setNodes, revision]);
  useEffect(() => {
    if (!grouping.enabled || nodes.some((node) => node.dragging)) return;
    setNodes((current) =>
      separateCanvasGroups(current, grouping, hiddenGroups, viewport.zoom),
    );
  }, [nodes, grouping, hiddenGroups, setNodes, viewport.zoom]);
  const frames = useMemo(
    () => groupBounds(nodes, grouping, hiddenGroups),
    [nodes, grouping, hiddenGroups],
  );
  const handleNodesChange = useCallback(
    (changes: NodeChangeset<TableNode>) => {
      onNodesChange(changes);
      const selectionChanges = changes.getByType("select");
      const picked = selectionChanges.find((c) => c.selected);
      if (picked)
        setSelection((previous) =>
          "tableId" in previous && previous.tableId === picked.id
            ? previous
            : { kind: "table", tableId: picked.id },
        );
      else if (
        selectionChanges.some((c) => !c.selected && c.id === selectedTableId)
      )
        setSelection({ kind: "database" });
    },
    [onNodesChange, selectedTableId, setSelection],
  );
  useEffect(() => {
    if (tab !== "Canvas" || canvasMode !== "relations") return;
    const timer = setTimeout(() => {
      if (viewIntent && appliedView.current !== viewIntent.id) {
        appliedView.current = viewIntent.id;
        void flow.setViewport(viewIntent.viewport, { duration: 0 });
      } else {
        const bounds = canvasBounds(
          groupBounds(flow.getNodes(), grouping, hiddenGroups),
        );
        if (bounds)
          void flow.fitBounds(bounds, { padding: "10%", duration: 200 });
        else
          void flow.fitView({ padding: "12%", maxZoom: 0.95, duration: 200 });
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [
    canvasMode,
    layoutVersion,
    schema,
    neighbors,
    tab,
    flow,
    grouping,
    groupOrientation,
    hiddenGroups,
    viewIntent,
  ]);
  function layout() {
    setFocusedTableGroup(null);
    if (canvasMode === "access") {
      accessActions.current?.layout();
      return;
    }
    setNodes(decorate(layoutNodes));
    setLayoutVersion((v) => v + 1);
  }
  const tableSelection: Selection | undefined = table
    ? { kind: "table", tableId: table.id }
    : undefined;
  const path = [
    ...(table && tableSelection
      ? [
          {
            id: selectionKey(tableSelection),
            label: displayTablePath(table, grouping),
          },
        ]
      : []),
    ...selectionBreadcrumb(graph, current, table),
  ];
  const currentState: WorkspaceState = {
    canvasMode,
    accessCanvas: accessState,
    onlyUserAccessPaths,
    onlyActiveAccessPaths,
    accessUserId,
    grouping,
    hiddenGroups: [...hiddenGroups],
    schema,
    showAuxiliary,
    neighbors,
    grid,
    minimap,
    groupOrientation,
    selection: current,
    positions: nodes.map((node) => ({
      key: relationKey(node.data.table.schema, node.data.table.name),
      ...node.position,
    })),
    viewport,
    focusKeys,
    focusNeighbors,
    tree: treeState,
  };
  const serializedState = JSON.stringify(currentState);
  useEffect(() => {
    if (storageError) return;
    const timer = setTimeout(() => {
      const state = workspaceStateSchema.parse(JSON.parse(serializedState));
      update((saved) => ({
        ...saved,
        workspaces: [
          ...saved.workspaces.filter(
            (workspace) => workspace.id !== "auto:" + identity,
          ),
          {
            id: "auto:" + identity,
            name: "Last session",
            connectionKey: identity,
            state,
          },
        ],
      }));
    }, 750);
    return () => clearTimeout(timer);
  }, [serializedState, storageError, update, identity]);
  const navigateHistory = useCallback(
    (direction: number) => {
      const next = stepHistory(history, direction);
      const target = next.entries[next.index];
      if (target) choose(target);
      setHistory(next);
    },
    [history, choose],
  );
  const workspaceElement = useRef<HTMLElement | null>(null);
  useEffect(() => {
    function handleHistoryShortcut(event: KeyboardEvent) {
      if (
        !event.altKey ||
        !(event.target instanceof Node) ||
        !workspaceElement.current?.contains(event.target)
      )
        return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      navigateHistory(event.key === "ArrowLeft" ? -1 : 1);
    }
    window.addEventListener("keydown", handleHistoryShortcut);
    return () => window.removeEventListener("keydown", handleHistoryShortcut);
  }, [navigateHistory]);

  function restoreWorkspace(state: WorkspaceState) {
    setOnlyActiveAccessPaths(state.onlyActiveAccessPaths ?? false);
    setOnlyUserAccessPaths(state.onlyUserAccessPaths ?? false);
    setAccessUserId(
      state.accessUserId ??
        (state.selection.kind === "role" ? state.selection.roleId : ""),
    );
    setCanvasMode(state.canvasMode ?? "relations");
    setAccessState(state.accessCanvas ?? { positions: [] });
    pendingPositions.current = state.positions;
    setGrouping(state.grouping);
    setHiddenGroups(new Set(state.hiddenGroups));
    setSchema(state.schema);
    setShowAuxiliary(state.showAuxiliary);
    setNeighbors(state.neighbors);
    setGrid(state.grid);
    setMinimap(state.minimap);
    setGroupOrientation(state.groupOrientation);
    setHistory({ entries: [state.selection], index: 0 });
    setFocusKeys(state.focusKeys);
    setFocusNeighbors(state.focusNeighbors);
    setTreeState(state.tree);
    setRevision((value) => value + 1);
    setViewIntent({ id: Date.now(), viewport: state.viewport });
    setTab("Canvas");
    setNotice("Workspace restored.");
  }
  function applyDiagram(keys: string[], includeNeighbors: boolean) {
    setCanvasMode("relations");
    setFocusKeys(keys);
    setFocusNeighbors(includeNeighbors);
    setNeighbors(false);
    setSelection({ kind: "database" });
    setLayoutVersion((value) => value + 1);
    setTab("Canvas");
    setNotice(
      keys.length
        ? `Focused diagram: ${keys.length} selected tables.`
        : "Showing all tables.",
    );
  }
  async function exportCatalog(
    format: "json" | "svg" | "pdf" | "sql" | "markdown",
  ) {
    setExporting(true);
    setNotice("");
    try {
      const scene = {
        title: graph.connection.database,
        nodes,
        edges,
        groups: frames,
      };
      if (format === "json")
        downloadFile(
          "database-schema.json",
          JSON.stringify(graph, null, 2),
          "application/json",
        );
      if (format === "svg")
        downloadFile(
          "database-diagram.svg",
          canvasMode === "access"
            ? (accessActions.current?.svg() ?? "")
            : diagramSvg(scene),
          "image/svg+xml",
        );
      if (format === "pdf") {
        if (canvasMode === "access")
          throw new Error(
            "Choose SVG to export the access diagram. PDF exports are available for table diagrams.",
          );
        const response = await fetch(fontUrl);
        if (!response.ok)
          throw new Error("The export font could not be loaded.");
        downloadFile(
          "database-diagram.pdf",
          await diagramPdf(scene, new Uint8Array(await response.arrayBuffer())),
          "application/pdf",
        );
      }
      if (format === "sql")
        downloadFile("database-schema.sql", schemaSql(graph), "text/plain");
      if (format === "markdown")
        downloadFile(
          "database-schema.md",
          schemaMarkdown(graph),
          "text/markdown",
        );
      setNotice("Export prepared.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Export failed.");
    } finally {
      setExporting(false);
    }
  }
  const openTables = resolveTableTabs(openedTables, catalog.tables, grouping);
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

  return (
    <main
      className="content-editor-shell database-editor"
      aria-label="Database editor"
      ref={workspaceElement}
    >
      <EditorCommandBar
        title={graph.connection.database}
        label="Database actions"
      >
        <button
          className="btn btn-outline-secondary btn-sm"
          aria-label="Change database"
          title="Change database"
          disabled={busy}
          onClick={onChangeDatabase}
        >
          <i className="bi bi-database-gear" aria-hidden="true" />
        </button>
        <span ref={setControlsTarget} />
        <button
          className="btn btn-outline-secondary btn-sm"
          disabled={busy}
          aria-label="Refresh"
          title="Refresh"
          onClick={onRefresh}
        >
          <i
            className={busy ? "bi bi-hourglass-split" : "bi bi-arrow-clockwise"}
            aria-hidden="true"
          />
        </button>
        <button
          className="btn btn-outline-secondary btn-sm"
          aria-label="Back in selection history"
          title="Back in selection history (Alt+Left)"
          disabled={history.index === 0}
          onClick={() => navigateHistory(-1)}
        >
          <i className="bi bi-arrow-left" aria-hidden="true" />
        </button>
        <button
          className="btn btn-outline-secondary btn-sm"
          aria-label="Forward in selection history"
          title="Forward in selection history (Alt+Right)"
          disabled={history.index >= history.entries.length - 1}
          onClick={() => navigateHistory(1)}
        >
          <i className="bi bi-arrow-right" aria-hidden="true" />
        </button>

        <Dropdown align="end">
          <Dropdown.Toggle
            variant="outline-secondary"
            size="sm"
            aria-label="Tools"
            title="Tools"
          >
            <i className="bi bi-tools" aria-hidden="true" />
          </Dropdown.Toggle>
          <Dropdown.Menu>
            {TOOL_NAMES.filter(
              (name) =>
                name !== "Access analysis" ||
                graph.provider.capabilities.permissions,
            ).map((name) => (
              <Dropdown.Item
                as="button"
                key={name}
                onClick={() => {
                  setTool(name);
                  setTab("Tools");
                }}
              >
                {name}
              </Dropdown.Item>
            ))}
          </Dropdown.Menu>
        </Dropdown>
        <Dropdown align="end">
          <Dropdown.Toggle
            variant="outline-secondary"
            size="sm"
            aria-label="Export"
            title="Export"
            disabled={exporting}
          >
            <EditorActionIcon action="data" />
          </Dropdown.Toggle>
          <Dropdown.Menu>
            {(
              [
                ["json", "Export JSON"],
                ["svg", "Export SVG"],
                ["pdf", "Export PDF"],
                ["sql", "Export SQL definitions"],
                ["markdown", "Export documentation"],
              ] as const
            ).map(([format, label]) => (
              <Dropdown.Item
                as="button"
                key={format}
                disabled={format === "pdf" && canvasMode === "access"}
                title={
                  format === "pdf" && canvasMode === "access"
                    ? "Use SVG to export the access diagram"
                    : undefined
                }
                onClick={() => void exportCatalog(format)}
              >
                {label}
              </Dropdown.Item>
            ))}
          </Dropdown.Menu>
        </Dropdown>
        <button
          className="btn btn-outline-secondary btn-sm"
          onClick={onLogout}
          disabled={busy}
          aria-label="Disconnect"
          title="Disconnect"
        >
          <EditorActionIcon action="cancel" />
        </button>
      </EditorCommandBar>
      {error && (
        <div className="alert alert-danger py-2 mx-2" role="alert">
          {error}
        </div>
      )}
      {storageError && (
        <div className="alert alert-warning py-2 mx-2" role="alert">
          {storageError}
        </div>
      )}
      {notice && <output className="tool-notice d-block">{notice}</output>}
      <EditorSidebarLayout
        className="content-editor-columns database-columns"
        aria-label="Database workspace"
        controlsTarget={controlsTarget}
        layoutActions={
          <>
            <Dropdown.Item
              as="button"
              onClick={() => setShowFocusedDiagrams(true)}
            >
              Focused diagrams
            </Dropdown.Item>
            <EditorSubmenu
              {...layoutSubmenus.item("Graph")}
              label="Graph"
              menuLabel="Graph"
              parentOpen={true}
            >
              <Dropdown.Item
                as="button"
                onClick={() => {
                  setTab("Canvas");
                  setFocusedTableGroup(null);
                  if (canvasMode === "access") {
                    accessActions.current?.fit();
                    return;
                  }
                  setNeighbors(false);
                  setSchema("");
                  void flow.fitView({ padding: "12%", duration: 200 });
                }}
                title="Fit all"
                aria-label="Fit all"
              >
                <i
                  className="bi bi-arrows-fullscreen me-2"
                  aria-hidden="true"
                />
                <span>Fit all</span>
              </Dropdown.Item>
              <Dropdown.Item
                as="button"
                onClick={layout}
                aria-label="Auto layout"
                title="Auto layout"
              >
                <EditorActionIcon action="templates" /> Auto layout
              </Dropdown.Item>
              <Dropdown.Item
                as="button"
                disabled={!table || canvasMode === "access"}
                aria-label="Neighborhood"
                aria-pressed={neighbors}
                title="Filter the canvas and minimap to the selected table and its direct foreign-key neighbors"
                onClick={() => {
                  setTab("Canvas");
                  setNeighbors((v) => !v);
                }}
              >
                <i className="bi bi-diagram-3 me-2" aria-hidden="true" />
                <span>Neighborhood</span>
              </Dropdown.Item>
            </EditorSubmenu>
            <EditorSubmenu
              {...layoutSubmenus.item("Canvas")}
              label="Canvas"
              menuLabel="Canvas options"
              parentOpen={true}
            >
              <EditorMenuChoice
                radio
                label="Tables and relationships"
                checked={canvasMode === "relations"}
                onChange={() => {
                  setCanvasMode("relations");
                  setTab("Canvas");
                }}
              />
              {(graph.provider.capabilities.users ||
                graph.provider.capabilities.roles ||
                graph.provider.capabilities.permissions) && (
                <EditorMenuChoice
                  radio
                  label="Users, roles and permissions"
                  checked={canvasMode === "access"}
                  onChange={() => {
                    setCanvasMode("access");
                    setTab("Canvas");
                  }}
                />
              )}
              {canvasMode === "access" && (
                <EditorMenuChoice
                  label="Selected user's access paths only"
                  checked={onlyUserAccessPaths}
                  disabled={!accessUser && !onlyUserAccessPaths}
                  onChange={() => setOnlyUserAccessPaths((value) => !value)}
                />
              )}
              {canvasMode === "access" && (
                <EditorMenuChoice
                  label="Active access paths only"
                  checked={onlyActiveAccessPaths}
                  disabled={!accessUser && !onlyActiveAccessPaths}
                  onChange={() => setOnlyActiveAccessPaths((value) => !value)}
                />
              )}
              <EditorMenuChoice
                label="Group tables by prefix"
                checked={grouping.enabled}
                onChange={() => {
                  const next = { ...grouping, enabled: !grouping.enabled };
                  setGrouping(next);
                  saveGrouping(groupingKey, next);
                }}
              />
              <EditorMenuChoice
                label="Color tables by prefix"
                checked={grouping.colorTables ?? false}
                onChange={() => {
                  const next = {
                    ...grouping,
                    colorTables: !grouping.colorTables,
                  };
                  setGrouping(next);
                  saveGrouping(groupingKey, next);
                }}
              />
              <EditorMenuChoice
                label="Show grid"
                checked={grid}
                onChange={() => setGrid((value) => !value)}
              />
              <EditorMenuChoice
                label="Show minimap"
                checked={minimap}
                onChange={() => setMinimap((value) => !value)}
              />
              <EditorMenuChoice
                label="Show archive and migration tables"
                checked={showAuxiliary}
                onChange={() => {
                  setShowAuxiliary((value) => !value);
                  setSchema("");
                  choose({ kind: "database" });
                }}
              />
            </EditorSubmenu>
            <EditorSubmenu
              {...layoutSubmenus.item("Schema")}
              label="Schema"
              menuLabel="Schemas"
              parentOpen={true}
            >
              {[
                "",
                ...new Set(catalog.tables.map((table) => table.schema)),
              ].map((value) => (
                <EditorMenuChoice
                  key={value}
                  radio
                  label={value || "All schemas"}
                  checked={schema === value}
                  onChange={() => {
                    setSchema(value);
                    choose({ kind: "database" });
                  }}
                />
              ))}
            </EditorSubmenu>
            {grouping.enabled && (
              <>
                <EditorSubmenu
                  {...layoutSubmenus.item("Group orientation")}
                  label="Group orientation"
                  menuLabel="Group orientation"
                  parentOpen={true}
                >
                  <EditorMenuChoice
                    radio
                    label="Compact group grid"
                    checked={groupOrientation === "grid"}
                    onChange={() => setGroupOrientation("grid")}
                  />
                  <EditorMenuChoice
                    radio
                    label="Tables in rows · groups stacked"
                    checked={groupOrientation === "rows"}
                    onChange={() => setGroupOrientation("rows")}
                  />
                  <EditorMenuChoice
                    radio
                    label="Tables in columns · groups side by side"
                    checked={groupOrientation === "columns"}
                    onChange={() => setGroupOrientation("columns")}
                  />
                </EditorSubmenu>
                <EditorSubmenu
                  {...layoutSubmenus.item("Groups")}
                  label="Groups"
                  menuLabel="Groups"
                  parentOpen={true}
                >
                  <Dropdown.Item
                    as="button"
                    disabled={collapsedGroupCount === 0}
                    onClick={expandAllGroups}
                  >
                    Expand all groups
                  </Dropdown.Item>
                  <Dropdown.Item
                    as="button"
                    disabled={collapsedGroupCount === availableGroupKeys.length}
                    onClick={collapseAllGroups}
                  >
                    Collapse all groups
                  </Dropdown.Item>
                </EditorSubmenu>
              </>
            )}
          </>
        }
        siteTheme={{
          themes: THEMES,
          theme: appearance.theme,
          onThemeChange: (value) => {
            const theme = THEMES.find((t) => t === value);
            if (theme) appearance.setTheme(theme);
          },
          mode: appearance.mode,
          onModeChange: appearance.setMode,
        }}
      >
        <DatabaseTree
          key={revision}
          initialState={treeState}
          onStateChange={rememberTree}
          graph={graph}
          grouping={grouping}
          hiddenGroups={hiddenGroups}
          onToggleGroup={toggleGroup}
          schema={schema}
          selection={current}
          onSelect={choose}
          onOpenTable={(tableId) => {
            choose({ kind: "table", tableId });
            setOpenedTables((current) =>
              current.some((entry) => entry.id === tableId)
                ? current
                : [...current, { id: tableId, tableId }],
            );
            setTab("table:" + tableId);
          }}
        />
        <section className="database-center" aria-label="Database views">
          <div className="nav nav-tabs editor-workspace-tabs">
            <EditorTabs
              id={tabId}
              label="Database editor views"
              items={tabItems}
              value={activeTab}
              getLabel={(id) => openTableByTab.get(id)?.label ?? id}
              closeLabel={(id) => {
                const opened = openTableByTab.get(id);
                return opened ? `Close ${opened.label} table` : undefined;
              }}
              onClose={(id) => {
                const opened = openTableByTab.get(id);
                if (!opened) return;
                setOpenedTables((current) =>
                  current.filter((entry) => entry.id !== opened.id),
                );
                if (tab === id) setTab("Canvas");
              }}
              panelId={(id) => {
                const opened = openTableByTab.get(id);
                return `${tabId}-panel-${opened ? "table-" + opened.id : id}`;
              }}
              onChange={(id) => {
                const opened = openTableByTab.get(id);
                if (opened) choose({ kind: "table", tableId: opened.tableId });
                setTab(id);
              }}
            />
          </div>
          <div
            className="editor-tab-content database-canvas-panel"
            id={`${tabId}-panel-Canvas`}
            role="tabpanel"
            aria-labelledby={`${tabId}-0`}
            hidden={activeTab !== "Canvas"}
          >
            <div
              className="database-canvas graph-editor-canvas-root"
              data-overview={canvasMode === "relations" && viewport.zoom < 0.3}
              aria-label={
                canvasMode === "access"
                  ? "Database access graph"
                  : "Database relationship graph"
              }
            >
              {activeTab === "Canvas" && canvasMode === "access" && (
                <AccessCanvas
                  key={revision}
                  graph={graph}
                  grouping={grouping}
                  orientation={groupOrientation}
                  hiddenGroups={hiddenGroups}
                  onToggleGroup={toggleGroup}
                  selection={current}
                  schema={schema}
                  onSelect={choose}
                  grid={grid}
                  minimap={minimap}
                  mode={appearance.mode}
                  onlyActivePaths={onlyActiveAccessPaths}
                  onlyUserPaths={onlyUserAccessPaths}
                  userId={accessUser?.id ?? ""}
                  initialState={accessState}
                  onState={setAccessState}
                  onActions={registerAccessActions}
                />
              )}
              {activeTab === "Canvas" && canvasMode === "relations" && (
                <ReactFlow<TableNode>
                  forceColorMode={appearance.mode}
                  nodes={nodes}
                  edges={edges}
                  nodeTypes={nodeTypes}
                  edgeTypes={edgeTypes}
                  onNodesChange={handleNodesChange}
                  onNodeClick={(_e, node) =>
                    choose({ kind: "table", tableId: node.id })
                  }
                  onPaneClick={() => choose({ kind: "database" })}
                  nodesConnectable={false}
                  edgesReconnectable={false}
                  deleteKeyCode={null}
                  minZoom={0.01}
                  maxZoom={1.8}
                  defaultViewport={
                    initialState?.viewport ?? { x: 0, y: 0, zoom: 1 }
                  }
                  onMoveEnd={(_event, value) => setViewport(value)}
                  fitViewOptions={{ padding: "12%", maxZoom: 0.95 }}
                  onlyRenderVisibleElements
                >
                  <CanvasGroups
                    groups={frames}
                    focusedKey={focusedTableGroup}
                    onToggle={toggleGroup}
                    onFocus={(group) => {
                      setFocusedTableGroup(group.key);
                      void flow.fitBounds(group, {
                        padding: "10%",
                        duration: 200,
                      });
                    }}
                  />
                  {grid && (
                    <Background
                      gap={24}
                      size={1}
                      color="var(--bs-border-color)"
                    />
                  )}
                  {minimap && (
                    <MiniMap
                      pannable
                      zoomable
                      nodeColor={(node) =>
                        node.id === selectedTableId
                          ? "var(--bs-primary-text-emphasis)"
                          : "var(--bs-secondary-color)"
                      }
                      nodeStrokeColor="var(--bs-emphasis-color)"
                      nodeStrokeWidth={2}
                      maskColor="color-mix(in srgb, var(--bs-body-bg) 75%, transparent)"
                    />
                  )}
                  <Controls showInteractive={false} />
                </ReactFlow>
              )}
              {canvasMode === "relations" && tables.length === 0 && (
                <div className="view-placeholder">
                  <h3>No visible relations</h3>
                  <p>
                    Choose another schema in Layout or connect with a role that
                    can read your tables.
                  </p>
                </div>
              )}
            </div>
          </div>

          {openTables.map((opened, index) => (
            <div
              key={opened.id}
              className="editor-tab-content database-table-panel"
              id={`${tabId}-panel-table-${opened.id}`}
              role="tabpanel"
              aria-labelledby={`${tabId}-${index + 1}`}
              hidden={tab !== "table:" + opened.id}
            >
              <TableTab
                referenceFilters={opened.filters}
                table={opened.table}
                graph={catalog}
                grouping={grouping}
                queryClient={queryClient}
                active={tab === "table:" + opened.id}
                onSelect={choose}
                onOpenTable={(tableId, filters) => {
                  const id =
                    "reference:" +
                    encodeURIComponent(referencedRowKey(tableId, filters));
                  choose({ kind: "table", tableId });
                  if (!openedTables.some((entry) => entry.id === id)) {
                    setOpenedTables((current) =>
                      current.some((entry) => entry.id === id)
                        ? current
                        : [...current, { id, tableId, filters }],
                    );
                  }
                  setTab("table:" + id);
                }}
              />
            </div>
          ))}
          <div
            className="editor-tab-content database-sql-panel"
            id={`${tabId}-panel-SQL`}
            role="tabpanel"
            aria-labelledby={`${tabId}-${tabItems.indexOf("SQL")}`}
            hidden={tab !== "SQL"}
          >
            <SqlView
              connection={graph.connection}
              queryClient={queryClient}
              active={tab === "SQL"}
            />
          </div>
          <div
            className="editor-tab-content"
            id={`${tabId}-panel-Settings`}
            role="tabpanel"
            aria-labelledby={`${tabId}-${tabItems.indexOf("Settings")}`}
            hidden={tab !== "Settings"}
          >
            <SettingsView
              graph={graph}
              queryClient={queryClient}
              active={tab === "Settings"}
              grouping={grouping}
              defaultGroups={defaultGrouping(
                filterCatalog(catalog, false).tables,
              )}
              onGrouping={(value) => {
                setGrouping(value);
                return saveGrouping(groupingKey, value);
              }}
            />
          </div>
          <div
            className="editor-tab-content"
            id={`${tabId}-panel-Source`}
            role="tabpanel"
            aria-labelledby={`${tabId}-${tabItems.indexOf("Source")}`}
            hidden={tab !== "Source"}
          >
            <SourceView graph={catalog} />
          </div>
          <div
            className="editor-tab-content"
            id={`${tabId}-panel-Tools`}
            role="tabpanel"
            aria-labelledby={`${tabId}-${tabItems.indexOf("Tools")}`}
            hidden={tab !== "Tools"}
          >
            {tab === "Tools" && (
              <ExplorerTools
                tool={tool}
                selection={current}
                onTool={setTool}
                graph={graph}
                onSelect={choose}
                library={library}
                update={update}
                identity={identity}
                state={currentState}
                onLoad={restoreWorkspace}
              />
            )}
          </div>
        </section>
        <DatabaseProperties
          grouping={grouping}
          graph={graph}
          selection={current}
          onSelect={choose}
        />
        <EditorStatusBar>
          <EditorCanvasToolbar
            title={graph.connection.database}
            selectedId={
              current.kind === "database" ? "" : selectionKey(current)
            }
            path={path}
            onSelect={(key) => {
              if (tableSelection && key === selectionKey(tableSelection))
                choose(tableSelection);
              else if (
                current.kind !== "database" &&
                key === selectionKey(current)
              )
                choose(current);
              else choose({ kind: "database" });
            }}
            label="Database selection"
            viewport={
              <span>
                {graph.tables.length} relations · {graph.foreignKeys.length}{" "}
                foreign keys
              </span>
            }
            actions={
              <small className="text-body-secondary">
                Read only · {graph.provider.label}{" "}
                {graph.connection.serverVersion.split(" ")[0]} · Refreshed{" "}
                {new Date(graph.capturedAt).toLocaleTimeString()}
              </small>
            }
          />
        </EditorStatusBar>
      </EditorSidebarLayout>
      <Modal
        show={showFocusedDiagrams}
        onHide={() => setShowFocusedDiagrams(false)}
        size="xl"
        className="focused-diagram-dialog"
        aria-labelledby="focused-diagram-title"
      >
        <Modal.Header closeButton>
          <Modal.Title id="focused-diagram-title">Focused diagrams</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <FocusedDiagramView
            graph={graph}
            queryClient={queryClient}
            library={library}
            identity={identity}
            state={currentState}
            update={update}
            onDiagram={(keys, neighbors) => {
              applyDiagram(keys, neighbors);
              setShowFocusedDiagrams(false);
            }}
          />
        </Modal.Body>
      </Modal>
    </main>
  );
}
export function Explorer(props: Readonly<Props>) {
  return (
    <ReactFlowProvider>
      <Workspace {...props} />
    </ReactFlowProvider>
  );
}
