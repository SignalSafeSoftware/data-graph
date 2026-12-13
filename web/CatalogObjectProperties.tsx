import { InspectorFrame } from "./InspectorFrame.js";
import { InspectorAccordionItem } from "./InspectorAccordionItem.js";
import type { DatabaseGraph } from "../shared/contracts/graph.js";
import type { Selection } from "./selection.js";
import { Property } from "./Property.js";
import { DependencyItems } from "./DependencyPanel.js";
export function CatalogObjectProperties({
  graph,
  objectId,
  onSelect,
}: Readonly<{
  graph: DatabaseGraph;
  objectId: string;
  onSelect: (selection: Selection) => void;
}>) {
  const object = graph.objects.find((item) => item.id === objectId);
  return (
    <InspectorFrame identity={objectId}>
      <InspectorAccordionItem title="Object properties" eventKey="properties">
        <Property label="Name" value={object?.identity} />
        <Property label="Schema" value={object?.schema} />
        <Property label="Kind" value={object?.kind} />
        {object?.attributes.map((item) => (
          <Property key={item.name} label={item.name} value={item.value} />
        ))}
        {object?.tableId && (
          <button
            type="button"
            className="btn btn-link btn-sm text-start"
            onClick={() => {
              if (object.tableId)
                onSelect({ kind: "table", tableId: object.tableId });
            }}
          >
            Open associated table
          </button>
        )}
        <label className="property-field">
          <span>Definition</span>
          <textarea
            className="form-control form-control-sm source-code"
            rows={8}
            readOnly
            value={
              object?.definition ??
              "Definition is not available to this connection."
            }
          />
        </label>
      </InspectorAccordionItem>
      {object && graph.provider.capabilities.dependencies && (
        <InspectorAccordionItem title="Dependencies" fields={false}>
          <DependencyItems
            graph={graph}
            entityId={object.id}
            onSelect={onSelect}
          />
        </InspectorAccordionItem>
      )}
    </InspectorFrame>
  );
}
