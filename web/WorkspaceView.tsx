import { useState } from "react";
import type { Library, WorkspaceState } from "./workspaces.js";
import { downloadFile } from "./exports/download.js";
export function WorkspaceView({
  library,
  identity,
  state,
  update,
  onLoad,
}: Readonly<{
  library: Library;
  identity: string;
  state: WorkspaceState;
  update: (change: (library: Library) => Library) => boolean;
  onLoad: (state: WorkspaceState) => void;
}>) {
  const [name, setName] = useState("");
  return (
    <section aria-label="Saved workspaces">
      <h3>Workspaces</h3>
      <p className="small text-body-secondary">
        Last session is saved automatically in this browser. Named workspaces
        include layout, viewport, groups, filters, selection and tree expansion.
      </p>
      <div className="tool-form">
        <label>
          <span>Workspace name</span>
          <input
            className="form-control form-control-sm"
            maxLength={100}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <button
          className="btn btn-outline-secondary btn-sm"
          disabled={!name.trim()}
          onClick={() => {
            if (
              update((current) => ({
                ...current,
                workspaces: [
                  ...current.workspaces,
                  {
                    id: crypto.randomUUID(),
                    name: name.trim(),
                    connectionKey: identity,
                    state,
                  },
                ],
              }))
            )
              setName("");
          }}
        >
          Save workspace
        </button>
        <button
          className="btn btn-outline-secondary btn-sm"
          onClick={() =>
            downloadFile(
              "database-workspace.json",
              JSON.stringify(
                { version: 1, connectionKey: identity, state },
                null,
                2,
              ),
              "application/json",
            )
          }
        >
          Export current workspace
        </button>
      </div>
      {library.workspaces
        .filter((item) => item.connectionKey === identity)
        .map((item) => (
          <div className="tool-list-row" key={item.id}>
            <span>{item.name}</span>
            <button
              className="btn btn-link btn-sm"
              onClick={() => onLoad(item.state)}
            >
              Restore
            </button>
            <button
              className="btn btn-link btn-sm"
              onClick={() =>
                update((current) => ({
                  ...current,
                  workspaces: current.workspaces.filter(
                    (workspace) => workspace.id !== item.id,
                  ),
                }))
              }
            >
              Remove
            </button>
          </div>
        ))}
    </section>
  );
}
