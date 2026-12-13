import { InspectorAccordionItem } from "./InspectorAccordionItem.js";
import { CatalogObjectProperties } from "./CatalogObjectProperties.js";
import { DependencyItems } from "./DependencyPanel.js";
import { Property } from "./Property.js";
import { AccessProperties } from "./AccessProperties.js";
import { displayTablePath } from "./grouping.js";
import type { Grouping } from "./grouping.js";
import { InspectorFrame } from "./InspectorFrame.js";
import type { DatabaseGraph } from "../shared/contracts/graph.js";
import type { Table } from "../shared/contracts/catalog.js";
import type { Selection } from "./selection.js";
export function DatabaseProperties({
  grouping,
  graph,
  selection,
  onSelect,
}: Readonly<{
  grouping: Grouping;
  graph: DatabaseGraph;
  selection: Selection;
  onSelect: (selection: Selection) => void;
}>) {
  if (selection.kind === "object")
    return (
      <CatalogObjectProperties
        graph={graph}
        objectId={selection.objectId}
        onSelect={onSelect}
      />
    );
  if (
    selection.kind === "role" ||
    selection.kind === "permission" ||
    selection.kind === "permissions"
  )
    return (
      <AccessProperties
        graph={graph}
        selection={selection}
        onSelect={onSelect}
      />
    );
  const table =
    "tableId" in selection
      ? graph.tables.find((t) => t.id === selection.tableId)
      : undefined;
  const column =
    selection.kind === "column"
      ? table?.columns.find((c) => c.name === selection.column)
      : undefined;
  const index =
    selection.kind === "index"
      ? table?.indexes.find((item) => item.id === selection.objectId)
      : undefined;
  const constraint =
    selection.kind === "constraint"
      ? table?.constraints.find((item) => item.id === selection.objectId)
      : undefined;
  const keys = graph.foreignKeys.filter(
    (f) => f.source === table?.id || f.target === table?.id,
  );
  const relevantKeys = keys.filter(
    (f) =>
      !column ||
      (f.source === table?.id && f.sourceColumns.includes(column.name)) ||
      (f.target === table?.id && f.targetColumns.includes(column.name)),
  );
  const permissionObjects = table
    ? graph.access.objects.filter(
        (object) =>
          object.tableId === table.id &&
          (column
            ? !object.column || object.column === column.name
            : !object.column),
      )
    : [];
  const constraints =
    table?.constraints.filter((item) =>
      graph.provider.capabilities.constraints.includes(item.kind),
    ) ?? [];
  const title = propertyTitle({ table, column, index, constraint });
  return (
    <InspectorFrame identity={title}>
      <InspectorAccordionItem title={title} label={title} eventKey="properties">
        {
          <SelectedFields
            graph={graph}
            table={table}
            column={column}
            index={index}
            constraint={constraint}
            keyCount={keys.length}
          />
        }
      </InspectorAccordionItem>
      {table && !index && !constraint && (
        <InspectorAccordionItem
          title="Relationships"
          fields={false}
          label="Relationships"
        >
          <div className="relationship-list">
            {relevantKeys.map((f) => {
              const source = graph.tables.find((t) => t.id === f.source);
              const target = graph.tables.find((t) => t.id === f.target);
              const related = f.source === table.id ? target : source;
              return (
                <div className="relationship-item" key={f.id}>
                  <button
                    className="btn btn-link btn-sm p-0 text-start"
                    title={related ? `${related.schema}.${related.name}` : ""}
                    onClick={() => {
                      if (related)
                        onSelect({ kind: "table", tableId: related.id });
                    }}
                  >
                    {related
                      ? displayTablePath(related, grouping)
                      : "Unknown table"}
                  </button>
                  <code>
                    {f.sourceColumns.join(", ")} → {f.targetColumns.join(", ")}
                  </code>
                  <small>{f.name}</small>
                  <small>
                    On delete: {f.onDelete} · On update: {f.onUpdate}
                  </small>
                </div>
              );
            })}
            {relevantKeys.length === 0 && (
              <p className="m-0 text-body-secondary">No items.</p>
            )}
          </div>
        </InspectorAccordionItem>
      )}
      {table &&
        graph.provider.capabilities.permissions &&
        permissionObjects.length > 0 && (
          <InspectorAccordionItem title="Permissions" fields={false}>
            <div className="relationship-list">
              {permissionObjects.map((object) => (
                <button
                  className="btn btn-link btn-sm p-0 text-start"
                  key={object.id}
                  onClick={() =>
                    onSelect({ kind: "permission", objectId: object.id })
                  }
                >
                  Inspect{" "}
                  {object.column
                    ? object.column + " permissions"
                    : "permissions"}
                </button>
              ))}
            </div>
          </InspectorAccordionItem>
        )}
      {table && graph.provider.capabilities.dependencies && (
        <InspectorAccordionItem title="Dependencies" fields={false}>
          <DependencyItems
            graph={graph}
            entityId={"relation:" + table.id}
            onSelect={onSelect}
          />
        </InspectorAccordionItem>
      )}
      {table && selection.kind === "table" && (
        <>
          {graph.provider.capabilities.indexes && (
            <Indexes table={table} onSelect={onSelect} />
          )}
          {!!graph.provider.capabilities.constraints.length && (
            <InspectorAccordionItem
              title="Constraints"
              fields={false}
              label="Constraints"
            >
              <div className="relationship-list">
                {constraints.map((item) => (
                  <div className="relationship-item" key={item.id}>
                    <button
                      className="btn btn-link btn-sm p-0 text-start"
                      onClick={() =>
                        onSelect({
                          kind: "constraint",
                          tableId: table.id,
                          objectId: item.id,
                        })
                      }
                    >
                      {item.name}
                    </button>
                    <small>{item.kind}</small>
                    <code>{item.definition}</code>
                  </div>
                ))}
                {!constraints.length && (
                  <p className="m-0 text-body-secondary">No items.</p>
                )}
              </div>
            </InspectorAccordionItem>
          )}
        </>
      )}
    </InspectorFrame>
  );
}
function Indexes({
  table,
  onSelect,
}: Readonly<{
  table: Table;
  onSelect: (selection: Selection) => void;
}>) {
  return (
    <InspectorAccordionItem title="Indexes" fields={false} label="Indexes">
      <div className="relationship-list">
        {table.indexes.map((index) => (
          <div className="relationship-item" key={index.name}>
            <button
              className="btn btn-link btn-sm p-0 text-start"
              onClick={() =>
                onSelect({
                  kind: "index",
                  tableId: table.id,
                  objectId: index.id,
                })
              }
            >
              {index.name}
            </button>
            <code>{index.definition}</code>
          </div>
        ))}
        {table.indexes.length === 0 && (
          <p className="m-0 text-body-secondary">No items.</p>
        )}
      </div>
    </InspectorAccordionItem>
  );
}

function Definition({
  label,
  value,
}: Readonly<{ label: string; value: string | null }>) {
  return (
    <label className="property-field">
      <span>{label}</span>
      <textarea
        className="form-control form-control-sm source-code"
        readOnly
        value={value ?? "Not available to this role"}
      />
    </label>
  );
}

type SelectedProperties = Readonly<{
  table: Table | undefined;
  column: Table["columns"][number] | undefined;
  index: Table["indexes"][number] | undefined;
  constraint: Table["constraints"][number] | undefined;
}>;
function propertyTitle({
  table,
  column,
  index,
  constraint,
}: SelectedProperties): string {
  if (index) return "Index properties";
  if (constraint) return "Constraint properties";
  if (column) return "Column properties";
  if (!table) return "Database properties";
  return table.kind === "view" || table.kind === "materialized view"
    ? "View properties"
    : "Table properties";
}
function identityLabel(identity: string): string | null {
  if (!identity) return null;
  return identity === "a" ? "Always" : "By default";
}
function SelectedFields({
  graph,
  table,
  column,
  index,
  constraint,
  keyCount,
}: SelectedProperties & Readonly<{ graph: DatabaseGraph; keyCount: number }>) {
  if (index)
    return (
      <>
        <Property label="Name" value={index.name} />
        <Property label="Table" value={table?.name} />
        <Property label="Schema" value={table?.schema} />
        <Property label="Method" value={index.method} />
        <Property label="Unique" value={index.unique} />
        <Property label="Primary" value={index.primary} />
        <Property
          label="Columns and expressions"
          value={index.columns.join(", ")}
        />
        <Definition label="Predicate" value={index.predicate ?? "—"} />
        <Definition label="Definition" value={index.definition} />
      </>
    );
  if (constraint)
    return (
      <>
        <Property label="Name" value={constraint.name} />
        <Property label="Table" value={table?.name} />
        <Property label="Schema" value={table?.schema} />
        <Property label="Kind" value={constraint.kind} />
        <Property label="Columns" value={constraint.columns.join(", ")} />
        <Property label="Deferrable" value={constraint.deferrable} />
        <Property
          label="Initially deferred"
          value={constraint.initiallyDeferred}
        />
        <Property label="Validated" value={constraint.validated} />
        <Definition label="Definition" value={constraint.definition} />
      </>
    );
  if (table)
    return (
      <>
        <Property label="Name" value={column?.name ?? table.name} />
        <Property label="Schema" value={table.schema} />
        {column ? (
          <>
            <Property label="Table" value={table.name} />
            <Property label="Data type" value={column.type} />
            <Property label="Nullable" value={column.nullable} />
            <Property label="Primary key" value={column.primaryKey} />
            <Property label="Default" value={column.defaultValue} />
            <Property label="Identity" value={identityLabel(column.identity)} />
            <Property label="Generated" value={column.generated || null} />
            <label>
              <span>Comment</span>
              <textarea
                className="form-control form-control-sm"
                readOnly
                value={column.comment ?? ""}
              />
            </label>
          </>
        ) : (
          <>
            <Property label="Kind" value={table.kind} />
            <Property label="Columns" value={table.columns.length} />
            <Property label="Foreign keys" value={keyCount} />
            {graph.provider.capabilities.indexes && (
              <Property label="Indexes" value={table.indexes.length} />
            )}
            {!!graph.provider.capabilities.constraints.length && (
              <Property label="Constraints" value={table.constraints.length} />
            )}
            {(table.kind === "view" || table.kind === "materialized view") &&
              graph.provider.capabilities.viewDefinitions && (
                <Definition label="View definition" value={table.definition} />
              )}
            <label>
              <span>Comment</span>
              <textarea
                className="form-control form-control-sm"
                readOnly
                value={table.comment ?? ""}
              />
            </label>
          </>
        )}
      </>
    );
  return (
    <>
      <Property label="Database" value={graph.connection.database} />
      <Property label="Server" value={graph.connection.host} />
      <Property label="Port" value={graph.connection.port} />
      <Property
        label={graph.provider.label}
        value={graph.connection.serverVersion}
      />
      <Property label="Relations" value={graph.tables.length} />
      <Property label="Foreign keys" value={graph.foreignKeys.length} />
    </>
  );
}
