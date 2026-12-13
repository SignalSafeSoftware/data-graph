import type { DatabaseGraph } from "../shared/contracts/graph.js";
import type { Selection } from "./selection.js";
import type { Library, WorkspaceState } from "./workspaces.js";
import { DependencyView } from "./DependencyView.js";
import { ComparisonView } from "./ComparisonView.js";
import { HealthView } from "./HealthView.js";
import { WorkspaceView } from "./WorkspaceView.js";
import { AccessAnalysisView } from "./AccessAnalysisView.js";
export const TOOL_NAMES = [
  "Dependencies",
  "Compare",
  "Access analysis",
  "Insights",
  "Workspaces",
] as const;
export type Tool = (typeof TOOL_NAMES)[number];
export function ExplorerTools({
  tool,
  onTool,
  graph,
  selection,
  onSelect,
  library,
  update,
  identity,
  state,
  onLoad,
}: Readonly<{
  tool: Tool;
  onTool: (tool: Tool) => void;
  graph: DatabaseGraph;
  selection: Selection;
  onSelect: (selection: Selection) => void;
  library: Library;
  update: (change: (library: Library) => Library) => boolean;
  identity: string;
  state: WorkspaceState;
  onLoad: (state: WorkspaceState) => void;
}>) {
  return (
    <div className="explorer-tools">
      <label className="tool-switch">
        <span>Tool</span>
        <select
          className="form-select form-select-sm"
          value={tool}
          onChange={(event) => {
            const value = TOOL_NAMES.find(
              (item) => item === event.target.value,
            );
            if (value) onTool(value);
          }}
        >
          {TOOL_NAMES.filter(
            (item) =>
              item !== "Access analysis" ||
              graph.provider.capabilities.permissions,
          ).map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </label>
      {tool === "Dependencies" && (
        <DependencyView
          graph={graph}
          selection={selection}
          onSelect={onSelect}
        />
      )}
      {tool === "Compare" && (
        <ComparisonView graph={graph} library={library} update={update} />
      )}
      {tool === "Access analysis" && (
        <AccessAnalysisView
          graph={graph}
          onSelect={onSelect}
          selection={selection}
        />
      )}
      {tool === "Insights" && <HealthView graph={graph} onSelect={onSelect} />}
      {tool === "Workspaces" && (
        <WorkspaceView
          library={library}
          identity={identity}
          state={state}
          update={update}
          onLoad={onLoad}
        />
      )}
    </div>
  );
}
