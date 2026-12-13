import { Background, Controls, MiniMap, ReactFlow } from "@xyflow/react";
import type { NodeChangeset, Viewport } from "@xyflow/react";
import { CanvasGroups } from "../CanvasGroups.js";
import { RelationshipEdge } from "../RelationshipEdge.js";
import { TableCard } from "../TableCard.js";
import type { TableNode, Relationship } from "../relationCanvasTypes.js";
import type { GroupBounds } from "../canvasTypes.js";
import type { Selection } from "../selection.js";
const nodeTypes = { table: TableCard };
const edgeTypes = { relationship: RelationshipEdge };
interface Props {
  mode: "light" | "dark";
  nodes: TableNode[];
  edges: Relationship[];
  handleNodesChange: (changes: NodeChangeset<TableNode>) => void;
  choose: (selection: Selection) => void;
  defaultViewport: Viewport;
  setViewport: (viewport: Viewport) => void;
  frames: GroupBounds[];
  focusedTableGroup: string | null;
  toggleGroup: (key: string) => void;
  setFocusedTableGroup: (key: string) => void;
  onFocusGroup: (group: GroupBounds) => void;
  grid: boolean;
  minimap: boolean;
  selectedTableId: string | null;
}
export function RelationCanvas({
  mode,
  nodes,
  edges,
  handleNodesChange,
  choose,
  defaultViewport,
  setViewport,
  frames,
  focusedTableGroup,
  toggleGroup,
  setFocusedTableGroup,
  onFocusGroup,
  grid,
  minimap,
  selectedTableId,
}: Readonly<Props>) {
  return (
    <ReactFlow<TableNode>
      forceColorMode={mode}
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      onNodesChange={handleNodesChange}
      onNodeClick={(_e, node) => choose({ kind: "table", tableId: node.id })}
      onPaneClick={() => choose({ kind: "database" })}
      nodesConnectable={false}
      edgesReconnectable={false}
      deleteKeyCode={null}
      minZoom={0.01}
      maxZoom={1.8}
      defaultViewport={defaultViewport}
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
          onFocusGroup(group);
        }}
      />
      {grid && <Background gap={24} size={1} color="var(--bs-border-color)" />}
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
  );
}
