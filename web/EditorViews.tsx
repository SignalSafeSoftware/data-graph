import { connectionTableScope } from "./databaseTable.js";
import type { QueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { GroupingSettings } from "./GroupingSettings.js";
import type { Grouping } from "./grouping.js";
import type { DatabaseGraph } from "../shared/contracts/graph.js";
export function SettingsView({
  grouping,
  graph,
  queryClient,
  active,
  defaultGroups,
  onGrouping,
}: Readonly<{
  grouping: Grouping;
  graph: DatabaseGraph;
  queryClient: QueryClient;
  active: boolean;
  defaultGroups: Grouping;
  onGrouping: (value: Grouping) => boolean;
}>) {
  const scope = useMemo(
    () => connectionTableScope(graph.connection),
    [graph.connection],
  );
  return (
    <div className="settings-view">
      <GroupingSettings
        queryClient={queryClient}
        scope={scope}
        active={active}
        value={grouping}
        defaults={defaultGroups}
        onApply={onGrouping}
      />
    </div>
  );
}
export function SourceView({ graph }: Readonly<{ graph: DatabaseGraph }>) {
  return (
    <section className="source-view" aria-label="Schema source">
      <header>
        <strong>Schema JSON</strong>
        <span className="text-body-secondary small">
          Read only · no credentials or row data
        </span>
      </header>
      <label className="visually-hidden" htmlFor="schema-source">
        Schema JSON source
      </label>
      <textarea
        className="form-control source-code"
        id="schema-source"
        readOnly
        spellCheck={false}
        value={JSON.stringify(graph, null, 2)}
      />
    </section>
  );
}
