import { useState } from "react";
import type { DatabaseGraph } from "../shared/contracts/graph.js";
import type { Selection } from "./selection.js";
import {
  dependenciesFor,
  entityLabel,
  entitySelection,
  selectedEntity,
} from "./catalog.js";
export function DependencyView({
  graph,
  selection,
  onSelect,
}: Readonly<{
  graph: DatabaseGraph;
  selection: Selection;
  onSelect: (selection: Selection) => void;
}>) {
  const [depth, setDepth] = useState(1);
  const id = selectedEntity(selection);
  if (!graph.provider.capabilities.dependencies)
    return <p>Dependency inspection is not supported by this adapter.</p>;
  return (
    <section aria-label="Dependency navigation">
      <h3>Dependencies and impact</h3>
      <p className="small text-body-secondary">
        Catalog-recorded dependencies only. Dynamic SQL and dependencies not
        recorded by the engine may be absent.
      </p>
      <label className="form-label">
        <span>Depth</span>
        <select
          className="form-select form-select-sm"
          value={depth}
          onChange={(event) => setDepth(Number(event.target.value))}
        >
          {[1, 2, 3, 4, 8].map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </label>
      {!id ? (
        <p>
          Select a table, view, routine or other catalog object in the tree.
        </p>
      ) : (
        <>
          <h4>{entityLabel(graph, id)}</h4>
          {(["references", "dependents"] as const).map((direction) => {
            const items = dependenciesFor(graph, id, direction, depth);
            return (
              <section key={direction}>
                <h5>
                  {direction === "references"
                    ? "References"
                    : "Referenced by / impact"}
                </h5>
                {!items.length ? (
                  <p>No items.</p>
                ) : (
                  <ul className="list-group mb-3">
                    {items.map((item) => (
                      <li className="list-group-item" key={item.id}>
                        <button
                          className="btn btn-link btn-sm text-start"
                          onClick={() =>
                            onSelect(entitySelection(graph, item.id))
                          }
                        >
                          {entityLabel(graph, item.id)}
                        </button>
                        <small className="d-block">
                          Depth {item.depth} · via{" "}
                          {entityLabel(graph, item.via)}
                        </small>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </>
      )}
    </section>
  );
}
