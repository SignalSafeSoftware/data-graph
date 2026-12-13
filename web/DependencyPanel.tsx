import type { DatabaseGraph } from "../shared/contracts/graph.js";
import type { Selection } from "./selection.js";
import { dependenciesFor, entityLabel, entitySelection } from "./catalog.js";
export function DependencyItems({
  graph,
  entityId,
  onSelect,
}: Readonly<{
  graph: DatabaseGraph;
  entityId: string;
  onSelect: (selection: Selection) => void;
}>) {
  const references = dependenciesFor(graph, entityId, "references"),
    dependents = dependenciesFor(graph, entityId, "dependents");
  return (
    <div className="relationship-list">
      {[
        { label: "References", items: references },
        { label: "Referenced by", items: dependents },
      ].map((section) => (
        <section key={section.label}>
          <strong>{section.label}</strong>
          {section.items.map((item) => (
            <button
              type="button"
              className="btn btn-link btn-sm d-block text-start"
              key={item.id}
              onClick={() => onSelect(entitySelection(graph, item.id))}
            >
              {entityLabel(graph, item.id)}
            </button>
          ))}
          {!section.items.length && (
            <p className="text-body-secondary small m-0">No items.</p>
          )}
        </section>
      ))}
    </div>
  );
}
