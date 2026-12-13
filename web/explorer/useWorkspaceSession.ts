import { useEffect } from "react";
import { workspaceStateSchema } from "../workspaces.js";
import type { WorkspaceState, Library } from "../workspaces.js";
export function useWorkspaceSession(
  currentState: WorkspaceState,
  identity: string,
  storageError: string,
  update: (change: (saved: Library) => Library) => boolean,
) {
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
}
