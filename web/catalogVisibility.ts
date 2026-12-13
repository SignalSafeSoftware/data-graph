import type { DatabaseGraph } from "../shared/contracts/graph.js";
import type { Table } from "../shared/contracts/catalog.js";
import { filterAccess } from "./access.js";
/** Archive schemas and Alembic bookkeeping are optional catalog details. */
export function filterCatalog(
  graph: DatabaseGraph,
  showAuxiliary: boolean,
): DatabaseGraph {
  const tables = graph.tables
    .filter(
      (table) =>
        (table.kind !== "view" || graph.provider.capabilities.views) &&
        (table.kind !== "materialized view" ||
          graph.provider.capabilities.materializedViews) &&
        (showAuxiliary ||
          (table.schema !== "archive" &&
            !table.schema.endsWith("_archive") &&
            !/^alembic_version(?:_|$)/.test(table.name))),
    )
    .map((table) => {
      const capabilities = graph.provider.capabilities;
      if (
        (capabilities.viewDefinitions || table.definition === null) &&
        (capabilities.indexes || table.indexes.length === 0) &&
        table.constraints.every((constraint) =>
          capabilities.constraints.includes(constraint.kind),
        )
      )
        return table;
      return {
        ...table,
        definition: graph.provider.capabilities.viewDefinitions
          ? table.definition
          : null,
        indexes: graph.provider.capabilities.indexes ? table.indexes : [],
        constraints: table.constraints.filter((constraint) =>
          graph.provider.capabilities.constraints.includes(constraint.kind),
        ),
      };
    });
  const ids = new Set(tables.map((table) => table.id));
  const access = filterAccess(graph, ids, showAuxiliary);
  const objects = graph.objects.filter(
    (object) =>
      graph.provider.capabilities.objects.includes(object.kind) &&
      (!object.tableId || ids.has(object.tableId)) &&
      (showAuxiliary ||
        (object.schema !== "archive" && !object.schema.endsWith("_archive"))),
  );
  const entityIds = new Set([
    ...tables.map((table) => "relation:" + table.id),
    ...objects.map((object) => object.id),
  ]);
  const dependencies = graph.dependencies.filter(
    (edge) => entityIds.has(edge.source) && entityIds.has(edge.target),
  );
  if (
    objects.length === graph.objects.length &&
    dependencies.length === graph.dependencies.length &&
    access === graph.access &&
    tables.length === graph.tables.length &&
    tables.every((table, index) => table === graph.tables[index])
  )
    return graph;
  return {
    ...graph,
    access,
    objects,
    dependencies,
    health: {
      ...graph.health,
      relations: graph.health.relations.filter((item) => ids.has(item.tableId)),
      indexes: graph.health.indexes.filter((item) => ids.has(item.tableId)),
    },
    tables,
    foreignKeys: graph.foreignKeys.filter(
      (key) => ids.has(key.source) && ids.has(key.target),
    ),
  };
}
export function visibleTables(
  graph: DatabaseGraph,
  schema: string,
  selected: string | null,
  neighbors: boolean,
): Table[] {
  let tables = graph.tables.filter((t) => !schema || t.schema === schema);
  if (neighbors && selected) {
    const ids = new Set([selected]);
    for (const f of graph.foreignKeys) {
      if (f.source === selected) ids.add(f.target);
      if (f.target === selected) ids.add(f.source);
    }
    tables = tables.filter((t) => ids.has(t.id));
  }
  return tables;
}
