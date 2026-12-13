import type { QueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { DatabaseGraph } from "../shared/contracts/graph.js";
import type { Library, WorkspaceState } from "./workspaces.js";
import { relationKey } from "./catalog.js";
import { DiagramTables } from "./DiagramTables.js";
export function FocusedDiagramView({
  graph,
  queryClient,
  library,
  identity,
  state,
  update,
  onDiagram,
}: Readonly<{
  graph: DatabaseGraph;
  queryClient: QueryClient;
  library: Library;
  identity: string;
  state: WorkspaceState;
  update: (change: (library: Library) => Library) => boolean;
  onDiagram: (keys: string[], neighbors: boolean) => void;
}>) {
  const [diagramName, setDiagramName] = useState("");
  const [keys, setKeys] = useState<string[]>(() =>
    state.focusKeys.length
      ? state.focusKeys
      : graph.tables.map((table) => relationKey(table.schema, table.name)),
  );
  const [neighbors, setNeighbors] = useState(state.focusNeighbors);
  return (
    <section className="focused-diagram-view" aria-label="Focused diagrams">
      <div className="tool-form">
        <label>
          <span>Diagram name</span>
          <input
            className="form-control form-control-sm"
            maxLength={100}
            value={diagramName}
            onChange={(event) => setDiagramName(event.target.value)}
          />
        </label>
        <label className="form-check">
          <input
            className="form-check-input"
            type="checkbox"
            checked={neighbors}
            onChange={(event) => setNeighbors(event.target.checked)}
          />
          <span>Include direct neighbors</span>
        </label>
        <button
          className="btn btn-outline-secondary btn-sm"
          disabled={!keys.length}
          onClick={() => onDiagram(keys, neighbors)}
        >
          Apply table selection
        </button>
        <button
          className="btn btn-outline-secondary btn-sm"
          onClick={() => onDiagram([], false)}
        >
          Show all tables
        </button>
        <button
          className="btn btn-outline-secondary btn-sm"
          disabled={!keys.length || !diagramName.trim()}
          onClick={() => {
            if (
              update((current) => ({
                ...current,
                diagrams: [
                  ...current.diagrams,
                  {
                    id: crypto.randomUUID(),
                    name: diagramName.trim(),
                    connectionKey: identity,
                    keys,
                    neighbors,
                  },
                ],
              }))
            )
              setDiagramName("");
          }}
        >
          Save diagram
        </button>
      </div>
      <DiagramTables
        graph={graph}
        queryClient={queryClient}
        selected={keys}
        onChange={setKeys}
      />
      <div className="saved-focused-diagrams">
        {library.diagrams
          .filter((item) => item.connectionKey === identity)
          .map((item) => (
            <div className="tool-list-row" key={item.id}>
              <span>
                {item.name} · {item.keys.length} selected tables
              </span>
              <button
                className="btn btn-link btn-sm"
                onClick={() => {
                  setKeys(item.keys);
                  setNeighbors(item.neighbors);
                  onDiagram(item.keys, item.neighbors);
                }}
              >
                Open diagram
              </button>
              <button
                className="btn btn-link btn-sm"
                onClick={() =>
                  update((current) => ({
                    ...current,
                    diagrams: current.diagrams.filter(
                      (diagram) => diagram.id !== item.id,
                    ),
                  }))
                }
              >
                Remove diagram
              </button>
            </div>
          ))}
      </div>
    </section>
  );
}
