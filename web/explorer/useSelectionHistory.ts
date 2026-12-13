import { useCallback, useMemo, useState } from "react";
import { historySelection, pushHistory } from "../history.js";
import type { NavigationHistory } from "../history.js";
import type { Selection } from "../selection.js";
export function useSelectionHistory(initialSelection: Selection) {
  const [history, setHistory] = useState<NavigationHistory>({
    entries: [initialSelection],
    index: 0,
  });
  const selection = useMemo<Selection>(
    () => historySelection(history),
    [history],
  );
  const setSelection = useCallback(
    (next: Selection | ((previous: Selection) => Selection)) =>
      setHistory((current) =>
        pushHistory(
          current,
          typeof next === "function" ? next(historySelection(current)) : next,
        ),
      ),
    [],
  );
  return { history, setHistory, selection, setSelection };
}
