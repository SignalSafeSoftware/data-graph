import type { Selection } from "./selection.js";
import { selectionKey } from "./selection.js";
export interface NavigationHistory {
  entries: Selection[];
  index: number;
}
export function historySelection(history: NavigationHistory): Selection {
  return history.entries[history.index] ?? { kind: "database" };
}
export function pushHistory(
  history: NavigationHistory,
  next: Selection,
): NavigationHistory {
  if (selectionKey(historySelection(history)) === selectionKey(next))
    return history;
  const entries = [...history.entries.slice(0, history.index + 1), next].slice(
    -100,
  );
  return { entries, index: entries.length - 1 };
}
export function stepHistory(
  history: NavigationHistory,
  delta: number,
): NavigationHistory {
  return {
    ...history,
    index: Math.max(
      0,
      Math.min(history.entries.length - 1, history.index + delta),
    ),
  };
}
