import { compareGraphKeys } from "./graphOrdering.js";
import { canvasBounds } from "./canvasPacking.js";
import {
  layoutAccessCanvas,
  accessGroupBounds,
  accessGroupEdges,
} from "./accessCanvasLayout.js";
import { CanvasGroups } from "./CanvasGroups.js";
import type { Grouping } from "./grouping.js";
import type { GroupOrientation } from "./canvasTypes.js";
import { useEffect, useMemo, useRef, useState, memo } from "react";
import {
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useNodesState,
  useNodesInitialized,
  useViewport,
  Handle,
  Position,
  BaseEdge,
  EdgeLabelRenderer,
  Background,
  MiniMap,
  Controls,
} from "@xyflow/react";
import type { NodeProps, EdgeProps } from "@xyflow/react";
import type { DatabaseGraph } from "../shared/contracts/graph.js";
import type { Selection } from "./selection.js";
import { SchemaIcon } from "./SchemaIcon.js";
import { accessCanvasModel } from "./accessCanvasModel.js";
import { routeAccessEdges } from "./accessCanvasRouting.js";
import { ACCESS_WIDTH, ACCESS_HEIGHT } from "./accessCanvasTypes.js";
import type { AccessNode, AccessEdge } from "./accessCanvasTypes.js";
import type { AccessCanvasState } from "./workspaces.js";
import { accessCanvasSvg } from "./accessCanvasSvg.js";
export interface AccessCanvasActions {
  fit: () => void;
  layout: () => void;
  svg: () => string;
}
export const AccessCard = memo(function AccessCard({
  data,
  selected,
}: NodeProps<AccessNode>) {
  return (
    <section
      style={{ width: ACCESS_WIDTH, height: ACCESS_HEIGHT }}
      className={
        "table-card access-card" +
        (selected ? " is-selected" : "") +
        (data.dimmed ? " access-dimmed" : "")
      }
      aria-label={data.kind + ": " + data.label}
      data-path-state={data.pathState}
    >
      <Handle
        type="target"
        position={Position.Left}
        id="in"
        isConnectable={false}
        style={{ top: ACCESS_HEIGHT / 2 }}
      />
      <header className="table-heading" title={data.fullLabel ?? data.label}>
        <SchemaIcon kind={data.icon} />
        <strong>{data.label}</strong>
      </header>
      <div className="access-card-body">
        <span className="access-kind">{data.kind}</span>
        {data.summary.map((line) => (
          <span key={line} title={line}>
            {line}
          </span>
        ))}
      </div>
      <Handle
        type="source"
        position={Position.Right}
        id="out"
        isConnectable={false}
        style={{ top: ACCESS_HEIGHT / 2 }}
      />
    </section>
  );
});
export const AccessLink = memo(function AccessLink(
  props: EdgeProps<AccessEdge>,
) {
  const data = props.data;
  if (!data) return null;
  const route = data.route ?? [];
  const first = route[0],
    last = route.at(-1);
  const points =
    first && last
      ? [
          { x: props.sourceX, y: props.sourceY },
          { x: first.x, y: props.sourceY },
          ...route,
          { x: last.x, y: props.targetY },
          { x: props.targetX, y: props.targetY },
        ]
      : [
          { x: props.sourceX, y: props.sourceY },
          { x: (props.sourceX + props.targetX) / 2, y: props.sourceY },
          { x: (props.sourceX + props.targetX) / 2, y: props.targetY },
          { x: props.targetX, y: props.targetY },
        ];
  const path = points
    .map((point, index) => `${index ? "L" : "M"}${point.x},${point.y}`)
    .join(" ");
  const label = data.labelBox;
  return (
    <>
      <BaseEdge
        id={props.id}
        path={path}
        style={props.style}
        {...(props.markerEnd ? { markerEnd: props.markerEnd } : {})}
      />
      {label?.anchor && (
        <path
          d={`M${label.anchor.x},${label.anchor.y} L${label.x},${label.y}`}
          className="relationship-label-connector"
          fill="none"
          stroke="var(--bs-body-color)"
          strokeDasharray="3 3"
        />
      )}
      {label && (
        <EdgeLabelRenderer>
          <div
            className="graph-editor-edge-label relationship-label access-edge-label nodrag nopan"
            title={data.fullLabel + " · " + data.pathState}
            data-path-state={data.pathState}
            style={{
              width: label.width,
              transform: `translate(-50%, -50%) translate(${label.x}px,${label.y}px)`,
              opacity: props.style?.opacity ?? 1,
            }}
          >
            {data.label}
          </div>
        </EdgeLabelRenderer>
      )}
      <title>{data.fullLabel + " · " + data.pathState}</title>
    </>
  );
});
const nodeTypes = { access: AccessCard },
  edgeTypes = { access: AccessLink };
interface Props {
  graph: DatabaseGraph;
  selection: Selection;
  schema: string;
  grouping: Grouping;
  orientation: GroupOrientation;
  hiddenGroups: ReadonlySet<string>;
  onToggleGroup: (key: string) => void;
  onlyUserPaths: boolean;
  onlyActivePaths: boolean;
  userId: string;
  onSelect: (selection: Selection) => void;
  grid: boolean;
  minimap: boolean;
  mode: "light" | "dark";
  initialState: AccessCanvasState;
  onState: (state: AccessCanvasState) => void;
  onActions: (actions: AccessCanvasActions | null) => void;
}
function AccessWorkspace({
  graph,
  selection,
  schema,
  grouping,
  orientation,
  hiddenGroups,
  onToggleGroup,
  onlyUserPaths,
  onlyActivePaths,
  userId,
  onSelect,
  grid,
  minimap,
  mode,
  initialState,
  onState,
  onActions,
}: Readonly<Props>) {
  const { zoom } = useViewport();
  const flow = useReactFlow<AccessNode, AccessEdge>(),
    initialized = useNodesInitialized();
  const [nodes, setNodes, onNodesChange] = useNodesState<AccessNode>([]);
  const [viewport, setViewport] = useState(initialState.viewport);
  const [initial] = useState(initialState);
  const fitted = useRef(false);
  const [focusedGroupIntent, setFocusedGroupIntent] = useState<{
    key: string;
    context: string;
  } | null>(null);
  const filteredPaths = onlyUserPaths || onlyActivePaths;
  const model = useMemo(() => {
    const original = accessCanvasModel(
      graph,
      selection,
      schema,
      filteredPaths ? { userId, activeOnly: onlyActivePaths } : undefined,
    );
    return {
      ...original,
      ...layoutAccessCanvas(
        original,
        graph,
        grouping,
        orientation,
        hiddenGroups,
      ),
    };
  }, [
    graph,
    selection,
    schema,
    filteredPaths,
    userId,
    onlyActivePaths,
    grouping,
    orientation,
    hiddenGroups,
  ]);
  const overviewPositions = useRef(
    new Map(
      (initial.layoutVersion === 2 ? initial.positions : []).map((item) => [
        item.key,
        { x: item.x, y: item.y },
      ]),
    ),
  );
  const layoutContext = useRef("");
  const overviewLayoutKey = useRef(initial.layoutKey ?? "");
  const layoutKey = JSON.stringify([
    grouping,
    orientation,
    [...hiddenGroups].sort(compareGraphKeys),
  ]);
  const userContext = "user:" + userId + (onlyActivePaths ? ":active" : ":all");
  const context = layoutKey + (filteredPaths ? userContext : "overview");
  const focusedGroup =
    focusedGroupIntent?.context === context ? focusedGroupIntent.key : null;
  useEffect(() => {
    const changed = layoutContext.current !== context;
    if (overviewLayoutKey.current !== layoutKey) {
      overviewPositions.current.clear();
      overviewLayoutKey.current = layoutKey;
    }
    layoutContext.current = context;
    setNodes((old) =>
      model.nodes.map((node) => {
        const previous = old.find((item) => item.id === node.id),
          saved = overviewPositions.current.get(node.data.key);
        const previousPosition = changed ? undefined : previous?.position;
        const fallbackPosition = filteredPaths
          ? node.position
          : (saved ?? node.position);
        return { ...node, position: previousPosition ?? fallbackPosition };
      }),
    );
  }, [model, setNodes, context, filteredPaths, layoutKey]);
  const groups = useMemo(
    () => accessGroupBounds(model.groups, nodes),
    [model.groups, nodes],
  );
  const bounds = useMemo(
    () =>
      canvasBounds([
        ...groups,
        ...nodes
          .filter((node) => !node.hidden)
          .map((node) => ({
            ...node.position,
            width: ACCESS_WIDTH,
            height: ACCESS_HEIGHT,
          })),
      ]),
    [groups, nodes],
  );
  const edges = useMemo(
    () =>
      routeAccessEdges(
        nodes,
        accessGroupEdges(nodes, model.edges, focusedGroup),
      ),
    [nodes, model.edges, focusedGroup],
  );
  useEffect(() => {
    if (initialized && !fitted.current) {
      fitted.current = true;
      if (initial.layoutVersion === 2 && initial.viewport)
        void flow.setViewport(initial.viewport, { duration: 0 });
      else void flow.fitView({ padding: "15%", maxZoom: 0.95 });
    }
  }, [initialized, flow, initial]);
  useEffect(() => {
    if (
      !nodes.length ||
      nodes.length !== model.nodes.length ||
      !nodes.every((node, index) => node.data === model.nodes[index]?.data)
    )
      return;
    if (!filteredPaths)
      for (const node of nodes)
        overviewPositions.current.set(node.data.key, node.position);
    onState({
      layoutVersion: 2,
      layoutKey,
      positions: [...overviewPositions.current].map(([key, position]) => ({
        key,
        ...position,
      })),
      ...(viewport ? { viewport } : {}),
    });
  }, [nodes, viewport, onState, filteredPaths, model, layoutKey]);
  useEffect(() => {
    onActions({
      fit: () => {
        setFocusedGroupIntent(null);
        if (bounds)
          void flow.fitBounds(bounds, { padding: "10%", duration: 200 });
      },
      layout: () => {
        setFocusedGroupIntent(null);
        setNodes(model.nodes);
        const fresh = canvasBounds([
          ...model.groups,
          ...model.nodes
            .filter((node) => !node.hidden)
            .map((node) => ({
              ...node.position,
              width: ACCESS_WIDTH,
              height: ACCESS_HEIGHT,
            })),
        ]);
        if (fresh)
          void flow.fitBounds(fresh, { padding: "10%", duration: 200 });
      },
      svg: () =>
        accessCanvasSvg(graph.connection.database, nodes, edges, groups),
    });
    return () => onActions(null);
  }, [
    onActions,
    flow,
    model,
    nodes,
    edges,
    setNodes,
    graph.connection.database,
    groups,
    bounds,
  ]);
  const lastSelection = useRef("");
  const lastFitContext = useRef(context);
  useEffect(() => {
    const key =
      context +
      (filteredPaths ? "" : JSON.stringify(selection)) +
      JSON.stringify(model.nodes.map((node) => node.id)) +
      JSON.stringify(model.edges.map((edge) => edge.id));
    if (
      lastSelection.current === key ||
      (!initialized && nodes.some((node) => !node.hidden))
    )
      return;
    if (
      !nodes.every((node, index) => node.data === model.nodes[index]?.data) ||
      nodes.length !== model.nodes.length
    )
      return;
    const selected = nodes.find(
      (node) =>
        node.selected &&
        JSON.stringify(node.data.selection) === JSON.stringify(selection),
    );
    const fitAll = filteredPaths || lastFitContext.current !== context;
    if (!selected && !fitAll) return;
    lastFitContext.current = context;
    lastSelection.current = key;
    if (fitAll && bounds) {
      void flow.fitBounds(bounds, { padding: "10%", duration: 200 });
      return;
    }
    void flow.fitView({
      nodes: fitSelectionNodes(nodes, edges, selected, fitAll),
      padding: "8%",
      maxZoom: filteredPaths ? 1.2 : 0.95,
      duration: 200,
    });
  }, [
    selection,
    nodes,
    edges,
    initialized,
    flow,
    context,
    filteredPaths,
    model,
    bounds,
  ]);
  return (
    <div className="access-canvas-shell" data-overview={zoom < 0.3}>
      <output className="access-canvas-context d-block">
        <strong>Access</strong> · {model.context}
        {focusedGroup
          ? ` · Group: ${groups.find((group) => group.key === focusedGroup)?.label ?? ""}`
          : ""}
        <span>
          {accessPathSummary(onlyActivePaths, model.edges.length)}
          {model.limited ? " · Metadata is incomplete" : ""}
        </span>
      </output>
      <div
        className="access-canvas-flow"
        aria-label="Users, roles and permissions graph"
      >
        <ReactFlow<AccessNode, AccessEdge>
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          forceColorMode={mode}
          onNodesChange={(changes) => {
            onNodesChange(changes);
            const picked = changes
              .getByType("select")
              .find((change) => change.selected);
            const node = picked
              ? nodes.find((item) => item.id === picked.id)
              : undefined;
            if (
              node &&
              JSON.stringify(node.data.selection) !== JSON.stringify(selection)
            )
              onSelect(node.data.selection);
            else if (
              !picked &&
              changes
                .getByType("select")
                .some(
                  (change) =>
                    !change.selected &&
                    nodes.some(
                      (item) =>
                        item.id === change.id &&
                        JSON.stringify(item.data.selection) ===
                          JSON.stringify(selection),
                    ),
                )
            )
              onSelect({ kind: "permissions" });
          }}
          onNodeClick={(_event, node) => onSelect(node.data.selection)}
          onPaneClick={() => onSelect({ kind: "permissions" })}
          onMoveEnd={(_event, value) => setViewport(value)}
          nodesConnectable={false}
          edgesReconnectable={false}
          deleteKeyCode={null}
          minZoom={0.01}
          maxZoom={1.8}
          defaultViewport={initial.viewport ?? { x: 0, y: 0, zoom: 1 }}
          onlyRenderVisibleElements
        >
          <CanvasGroups
            groups={groups}
            noun="items"
            focusedKey={focusedGroup}
            onToggle={onToggleGroup}
            onFocus={(group) => {
              setFocusedGroupIntent({ key: group.key, context });
              void flow.fitBounds(group, { padding: "10%", duration: 200 });
            }}
          />
          {grid && (
            <Background gap={24} size={1} color="var(--bs-border-color)" />
          )}
          {minimap && (
            <MiniMap
              pannable
              zoomable
              nodeColor={(node) =>
                node.data.pathState === "active"
                  ? "var(--bs-primary)"
                  : "var(--bs-secondary-color)"
              }
              nodeStrokeColor="var(--bs-emphasis-color)"
              maskColor="color-mix(in srgb, var(--bs-body-bg) 75%, transparent)"
            />
          )}
          <Controls showInteractive={false} />
        </ReactFlow>
        {!model.nodes.length && (
          <div className="view-placeholder">
            <p>
              {filteredPaths
                ? "Select a user in the tree to show their access paths."
                : "No access metadata is visible for this connection."}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
export function AccessCanvas(props: Readonly<Props>) {
  return (
    <ReactFlowProvider>
      <AccessWorkspace {...props} />
    </ReactFlowProvider>
  );
}

export function fitSelectionNodes(
  nodes: AccessNode[],
  edges: AccessEdge[],
  selected: AccessNode | undefined,
  fitAll: boolean,
) {
  if (fitAll) return nodes.map((node) => ({ id: node.id }));
  if (!selected) return [];
  return [
    { id: selected.id },
    ...edges
      .filter((edge) => edge.data?.highlighted)
      .flatMap((edge) => [{ id: edge.source }, { id: edge.target }]),
  ];
}
function accessPathSummary(activeOnly: boolean, edgeCount: number) {
  if (!activeOnly)
    return "Solid highlight: active grants · Dashed: inactive, restricted or uncertain";
  return edgeCount
    ? "Only confirmed active paths are shown."
    : "No active access paths are visible in this metadata.";
}
