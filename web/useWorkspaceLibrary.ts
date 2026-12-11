import { useCallback, useEffect, useState } from "react";
import {
  emptyLibrary,
  LIBRARY_KEY,
  readLibrary,
  writeLibrary,
} from "./workspaces.js";
import type { Library } from "./workspaces.js";
function load() {
  try {
    return { library: readLibrary(localStorage), error: "" };
  } catch {
    return {
      library: emptyLibrary(),
      error:
        "Saved browser data could not be read. It has been left unchanged.",
    };
  }
}
export function useWorkspaceLibrary() {
  const [state, setState] = useState(load);
  const update = useCallback((change: (library: Library) => Library) => {
    try {
      const library = change(readLibrary(localStorage));
      writeLibrary(localStorage, library);
      setState({ library, error: "" });
      return true;
    } catch {
      setState((current) => ({
        ...current,
        error:
          "Could not save browser data. Check storage space or export and remove older snapshots.",
      }));
      return false;
    }
  }, []);
  useEffect(() => {
    const handle = (event: StorageEvent) => {
      if (event.key === LIBRARY_KEY) setState(load());
    };
    window.addEventListener("storage", handle);
    return () => window.removeEventListener("storage", handle);
  }, []);
  return { library: state.library, storageError: state.error, update };
}
