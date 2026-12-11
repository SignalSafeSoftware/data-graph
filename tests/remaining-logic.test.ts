import { test } from "node:test";
import assert from "node:assert/strict";
import { filterAccess, roleName } from "../web/access.js";
import { explainAccess, membershipPath } from "../web/accessAnalysis.js";
import {
  accessCanvasModel,
  accessObjectNodeId,
  routeAccessEdges,
} from "../web/accessCanvasModel.js";
import {
  layoutAccessCanvas,
  accessGroupBounds,
  accessGroupEdges,
} from "../web/accessCanvasLayout.js";
import { accessCanvasSvg } from "../web/accessCanvasSvg.js";
import { packCanvasGroups } from "../web/canvasPacking.js";
import {
  createEdges,
  createNodes,
  filterCatalog,
  visibleTables,
} from "../web/graph.js";
import { databaseTreeRows } from "../web/graphTreeModel.js";
import { resolveSelection, selectionKey } from "../web/selection.js";
import type { Selection } from "../web/selection.js";
import { schemaTableColumns } from "../web/schemaTableColumns.js";
import { orthogonalRoute, routeLabel } from "../web/routing.js";
import { richGraph } from "./ui-fixtures.js";
import { graphSchema } from "../shared/contracts.js";
import { fixture } from "./fixtures.js";

const grouping = {
  enabled: true,
  rules: [
    { prefix: "account", label: "Accounts" },
    { prefix: "read", label: "Readers" },
  ],
};

test("access filtering drops foreign relations and archive scopes while retaining unscoped objects", () => {
  const graph = richGraph();
  const base = graph.access.objects[0];
  assert.ok(base);
  graph.access.objects.push(
    { ...base, id: "archive", tableId: null, schema: "old_archive" },
    { ...base, id: "scope", tableId: null, schema: null },
    { ...base, id: "unseen", tableId: "missing", schema: "public" },
  );
  assert.equal(roleName(graph, "missing"), "Unknown role");
  const filtered = filterAccess(graph, new Set(["1"]), false);
  assert.deepEqual(
    filtered.objects.map((object) => object.id),
    ["object", "scope"],
  );
  assert.equal(
    filterAccess(graph, new Set(["1", "missing"]), true),
    graph.access,
  );
});

test("access explanation handles missing membership paths, PUBLIC and direct grants, column inheritance and MySQL scopes", () => {
  const graph = richGraph();
  const grant = graph.access.grants[0];
  const object = graph.access.objects[0];
  assert.ok(grant);
  assert.ok(object);
  graph.access.grants.push(
    { ...grant, id: "direct", granteeId: "reader" },
    { ...grant, id: "public", granteeId: null },
  );
  graph.access.memberships = [];
  const inherited = explainAccess(graph, "reader", "object", "SELECT");
  assert.ok(inherited);
  assert.deepEqual(
    inherited.reasons.find((reason) => reason.kind === "Inherited")?.path,
    [],
  );
  assert.deepEqual(
    inherited.reasons.find((reason) => reason.kind === "PUBLIC")?.path,
    ["PUBLIC"],
  );
  assert.equal(
    inherited.reasons.find((reason) => reason.kind === "Direct")?.grant.id,
    "direct",
  );
  assert.equal(explainAccess(graph, "missing", "object", "SELECT"), null);
  assert.equal(explainAccess(graph, "reader", "missing", "SELECT"), null);
  assert.equal(
    explainAccess(graph, "reader", "object", "UPDATE")?.effective,
    false,
  );
  graph.access.objects.push({ ...object, id: "column", column: "id" });
  assert.equal(
    explainAccess(graph, "reader", "column", "SELECT")?.reasons.length,
    3,
  );
  graph.access.objects = graph.access.objects.filter(
    (item) => item.id !== "object",
  );
  const columnOnly = explainAccess(graph, "reader", "column", "SELECT");
  assert.ok(columnOnly);
  assert.equal(columnOnly.rowSecurity, false);
  graph.access.objects.push(
    { ...object, id: "server", kind: "server", schema: null, tableId: null },
    { ...object, id: "schema", kind: "schema", tableId: null },
    {
      ...object,
      id: "other-schema",
      kind: "schema",
      schema: "other",
      tableId: null,
    },
  );
  graph.access.grants.push(
    { ...grant, id: "server-grant", objectId: "server", granteeId: null },
    { ...grant, id: "schema-grant", objectId: "schema", granteeId: "reader" },
    {
      ...grant,
      id: "elsewhere",
      objectId: "other-schema",
      granteeId: "reader",
    },
  );
  graph.connection.adapter = "mysql";
  const scopes = explainAccess(graph, "reader", "column", "SELECT");
  assert.ok(scopes);
  assert.deepEqual(
    scopes.reasons.map((reason) => reason.grant.id),
    ["server-grant", "schema-grant"],
  );
  assert.equal(scopes.effective, null);
  graph.access.objects.push({ ...object, id: "unscoped", tableId: null });
  assert.equal(
    explainAccess(graph, "reader", "unscoped", "SELECT")?.rowSecurity,
    false,
  );
});

test("membership traversal terminates across duplicate paths and cycles without inventing access", () => {
  const graph = richGraph();
  graph.access.memberships = [
    {
      memberId: "start",
      roleId: "left",
      grantorId: "admin",
      adminOption: false,
    },
    {
      memberId: "start",
      roleId: "right",
      grantorId: "admin",
      adminOption: false,
    },
    { memberId: "left", roleId: "end", grantorId: "admin", adminOption: false },
    {
      memberId: "right",
      roleId: "end",
      grantorId: "admin",
      adminOption: false,
    },
    {
      memberId: "end",
      roleId: "start",
      grantorId: "admin",
      adminOption: false,
    },
  ];
  assert.equal(membershipPath(graph, "start", "missing"), null);
  assert.deepEqual(membershipPath(graph, "start", "end"), [
    "start",
    "left",
    "end",
  ]);
});

test("catalog capability filtering hides unsupported metadata, view types and dangling health entries", () => {
  const graph = richGraph();
  const first = graph.tables[0];
  assert.ok(first);
  first.definition = "SELECT 1";
  graph.tables.push(
    { ...first, id: "view", name: "view", kind: "view" },
    {
      ...first,
      id: "materialized",
      name: "materialized",
      kind: "materialized view",
    },
  );
  const policy = graph.objects[0];
  assert.ok(policy);
  graph.objects.push({
    ...policy,
    id: "archived-policy",
    schema: "archive",
    tableId: null,
  });
  graph.provider.capabilities.views = false;
  graph.provider.capabilities.materializedViews = false;
  graph.provider.capabilities.indexes = false;
  graph.provider.capabilities.viewDefinitions = false;
  graph.provider.capabilities.constraints = [];
  const hidden = filterCatalog(graph, true);
  assert.equal(
    hidden.tables.some((table) => table.kind !== "table"),
    false,
  );
  assert.equal(hidden.tables[0]?.definition, null);
  assert.deepEqual(hidden.tables[0]?.indexes, []);
  assert.deepEqual(hidden.tables[0]?.constraints, []);
  assert.equal(
    hidden.health.relations.some((relation) => relation.tableId === "missing"),
    false,
  );
  assert.equal(
    filterCatalog(graph, false).objects.some(
      (object) => object.id === "archived-policy",
    ),
    false,
  );
  assert.deepEqual(
    visibleTables(fixture, "", "2", true).map((table) => table.id),
    ["1", "2"],
  );
  graph.provider.capabilities.indexes = true;
  graph.provider.capabilities.viewDefinitions = true;
  assert.equal(filterCatalog(graph, true).tables[0]?.definition, "SELECT 1");
});

test("relationship edges use measured dimensions, dim unrelated selections and reject incomplete composite metadata", () => {
  const nodes = createNodes(fixture.tables, fixture).map((node) => ({
    ...node,
    measured: { width: 500, height: 250 },
  }));
  const edges = createEdges(fixture, fixture.tables, "3", nodes);
  assert.equal(edges.length, 2);
  assert.equal(
    edges.every((edge) => edge.style?.opacity === 0.25),
    true,
  );
  assert.equal(
    edges.every((edge) => edge.data?.route?.length),
    true,
  );
  const graph = structuredClone(fixture);
  const key = graph.foreignKeys[0];
  assert.ok(key);
  key.targetColumns = [];
  assert.throws(
    () => createEdges(graph, graph.tables, null),
    /Incomplete foreign key/,
  );
  const packed = packCanvasGroups(
    [
      {
        key: "one",
        label: "One",
        hidden: false,
        items: [{ id: "a", width: 100, height: 100 }],
      },
      {
        key: "two",
        label: "Two",
        hidden: true,
        items: [{ id: "b", width: 100, height: 100 }],
      },
    ],
    "rows",
  );
  assert.equal(packed.groups[0]?.x, packed.groups[1]?.x);
  assert.ok((packed.groups[1]?.y ?? 0) > (packed.groups[0]?.y ?? 0));
});

test("selection resolution validates capability changes and degrades removed metadata at its owner", () => {
  const graph = richGraph();
  for (const selection of [
    { kind: "database" },
    { kind: "object", objectId: "policy" },
    { kind: "permissions" },
    { kind: "permission", objectId: "object" },
    { kind: "index", tableId: "1", objectId: "idx" },
    { kind: "constraint", tableId: "1", objectId: "check" },
  ] as const)
    assert.deepEqual(resolveSelection(graph, selection), selection);
  assert.equal(
    selectionKey({ kind: "index", tableId: "1", objectId: "a/b" }),
    "index:1:a%2Fb",
  );
  assert.equal(
    selectionKey({ kind: "constraint", tableId: "1", objectId: "a/b" }),
    "constraint:1:a%2Fb",
  );
  graph.provider.capabilities.objects = [];
  graph.provider.capabilities.permissions = false;
  graph.provider.capabilities.indexes = false;
  graph.provider.capabilities.constraints = [];
  for (const selection of [
    { kind: "object", objectId: "policy" },
    { kind: "permissions" },
    { kind: "permission", objectId: "object" },
  ] as const)
    assert.deepEqual(resolveSelection(graph, selection), { kind: "database" });
  for (const selection of [
    { kind: "index", tableId: "1", objectId: "idx" },
    { kind: "constraint", tableId: "1", objectId: "check" },
  ] as const)
    assert.deepEqual(resolveSelection(graph, selection), {
      kind: "table",
      tableId: "1",
    });
  graph.provider.capabilities.indexes = true;
  assert.deepEqual(
    resolveSelection(graph, {
      kind: "index",
      tableId: "1",
      objectId: "missing",
    }),
    { kind: "table", tableId: "1" },
  );
  const first = graph.tables[0];
  assert.ok(first);
  const ordinal = schemaTableColumns(first, graph).find(
    (column) => column.id === "ordinal",
  );
  assert.ok(ordinal);
  assert.equal(
    ordinal.value({
      ...(first.columns[0] ?? assert.fail("missing column")),
      name: "refreshed-away",
    }),
    0,
  );
});

test("access canvas represents locked dual-purpose accounts, limited MySQL scopes and unavailable membership paths", () => {
  const graph = richGraph();
  const reader = graph.access.roles[0];
  const membership = graph.access.memberships[0];
  const object = graph.access.objects[0];
  const grant = graph.access.grants[0];
  assert.ok(reader);
  assert.ok(membership);
  assert.ok(object);
  assert.ok(grant);
  reader.isRole = true;
  reader.accountLocked = true;
  membership.inheritOption = false;
  graph.access.memberships.push({ ...membership });
  graph.access.grants.push({ ...grant, id: "unrelated", granteeId: "admin" });
  let model = accessCanvasModel(graph, { kind: "role", roleId: "reader" });
  const dual = model.nodes.find(
    (node) =>
      node.data.selection.kind === "role" &&
      node.data.selection.roleId === "reader",
  );
  assert.ok(dual);
  assert.equal(dual.data.kind, "User and role");
  assert.ok(dual.data.summary.includes("Account locked"));
  assert.equal(
    model.edges.filter((edge) => edge.data?.fullLabel === "Member of").length,
    1,
  );
  graph.provider.capabilities.memberships = false;
  assert.equal(
    accessCanvasModel(graph, { kind: "database" }).edges.some(
      (edge) => edge.data?.fullLabel === "Member of",
    ),
    false,
  );
  graph.connection.adapter = "mysql";
  graph.provider.engine = "mysql";
  const readers = graph.access.roles.find((role) => role.id === "readers");
  assert.ok(readers);
  readers.isRole = true;
  graph.access.objects.push({
    ...object,
    id: "server",
    name: "Server",
    kind: "server",
    tableId: null,
    column: null,
    schema: null,
  });
  graph.access.mysqlAnalysis = {
    engine: "mysql",
    grantsComplete: true,
    membershipsComplete: false,
    defaultsComplete: false,
    defaults: [],
    activateAllOnLogin: false,
    mandatoryRoleIds: [],
    restrictionsComplete: true,
    restrictions: [
      { roleId: "reader", database: "graph_test", privileges: ["SELECT"] },
    ],
  };
  for (const privilege of [
    "SELECT",
    "UPDATE",
    "INSERT",
    "DELETE",
    "CREATE",
    "DROP",
  ])
    graph.access.grants.push({
      ...grant,
      id: "global:" + privilege,
      objectId: "server",
      privilege,
      granteeId: "reader",
      grantable: true,
    });
  model = accessCanvasModel(graph, { kind: "role", roleId: "reader" });
  assert.ok(
    model.nodes
      .find((node) => node.id === accessObjectNodeId("server"))
      ?.data.summary.includes("Global grants can have database exceptions"),
  );
  assert.ok(
    model.edges.some((edge) => edge.data?.label.includes("more privileges")),
  );
  assert.ok(
    model.edges.some((edge) => edge.data?.fullLabel.includes("grant option")),
  );
  assert.match(
    accessCanvasModel(graph, { kind: "role", roleId: "readers" }).context,
    /Role contents/,
  );
  assert.equal(
    accessCanvasModel(graph, { kind: "database" }, "", { userId: "missing" })
      .nodes.length,
    0,
  );
  assert.ok(graph.access.mysqlAnalysis);
  graph.access.mysqlAnalysis.engine = "mariadb";
  graph.access.mysqlAnalysis.restrictionsComplete = false;
  graph.provider.engine = "mariadb";
  const uncertain = accessCanvasModel(graph, {
    kind: "role",
    roleId: "reader",
  });
  assert.ok(
    uncertain.edges.some(
      (edge) =>
        edge.data?.pathState === "unknown" &&
        edge.style?.stroke === "var(--bs-warning-text-emphasis)",
    ),
  );
  graph.connection.adapter = "postgresql";
  reader.usableRoleIds = ["reader", "ghost", "readers"];
  graph.access.memberships = [
    {
      memberId: "reader",
      roleId: "ghost",
      grantorId: "admin",
      adminOption: false,
      inheritOption: true,
    },
    {
      memberId: "ghost",
      roleId: "readers",
      grantorId: "admin",
      adminOption: false,
    },
  ];
  assert.ok(
    accessCanvasModel(graph, { kind: "role", roleId: "reader" }).nodes.length >
      0,
  );
});

test("access grouping preserves permission scopes outside visible tables and handles detached export edges", () => {
  const graph = richGraph();
  const object = graph.access.objects[0];
  assert.ok(object);
  graph.access.objects.push(
    { ...object, id: "scope", name: "public", tableId: null, kind: "schema" },
    { ...object, id: "unseen", name: "unseen", tableId: "missing" },
  );
  const model = accessCanvasModel(graph, { kind: "database" });
  const layout = layoutAccessCanvas(model, graph, grouping, "grid", new Set());
  assert.ok(layout.groups.some((group) => group.key === "access:scope"));
  const scope = layout.nodes.find(
    (node) => node.id === accessObjectNodeId("unseen"),
  );
  assert.ok(scope);
  assert.equal(scope.data.groupKey, "access:scope");
  const ungrouped = layoutAccessCanvas(
    model,
    graph,
    { enabled: false, rules: [] },
    "columns",
    new Set(),
  );
  assert.deepEqual(ungrouped.groups, []);
  const frame = layout.groups[0];
  assert.ok(frame);
  assert.equal(
    accessGroupBounds([{ ...frame, hidden: true }], layout.nodes)[0]?.hidden,
    true,
  );
  assert.equal(accessGroupBounds([frame], [])[0], frame);
  assert.equal(
    accessGroupEdges(layout.nodes, layout.edges, "access:principals"),
    layout.edges,
  );
  assert.deepEqual(
    accessGroupEdges(layout.nodes, layout.edges, "unseen-group"),
    [],
  );
  const first = model.edges[0];
  assert.ok(first);
  const detached = { ...first, id: "detached", source: "gone" };
  const noData = { ...first, id: "missing-data" };
  delete noData.data;
  assert.equal(routeAccessEdges(model.nodes, [detached])[0], detached);
  assert.equal(routeAccessEdges(model.nodes, [noData])[0], noData);
  const nodes = model.nodes.map((node) => ({
    ...node,
    selected: false,
    data: {
      ...node.data,
      label:
        "A very long <permission> label that exceeds thirty-seven characters",
      summary: [
        "A detailed summary that exceeds forty-eight characters & retains its complete tooltip",
      ],
      pathState: "normal" as const,
    },
  }));
  const edge = {
    ...first,
    data: {
      ...(first.data ?? assert.fail("Missing edge data")),
      pathState: "inactive" as const,
      highlighted: false,
    },
  };
  const svg = accessCanvasSvg("Graph & permissions", nodes, [
    edge,
    detached,
    noData,
  ]);
  assert.match(svg, /stroke-dasharray="7 5"/);
  assert.match(svg, /Graph &amp; permissions/);
  assert.match(svg, /A very long &lt;permission&gt;/);
  assert.match(svg, /…/);
  assert.equal((svg.match(/<polyline/g) ?? []).length, 1);
});

test("tree collections support view filters, column-only searches, metadata activation and collapsed sections", () => {
  const graph = richGraph();
  const first = graph.tables[0];
  assert.ok(first);
  graph.tables.push(
    { ...first, id: "view", name: "view_accounts", kind: "view" },
    {
      ...first,
      id: "materialized",
      name: "materialized_accounts",
      kind: "materialized view",
    },
  );
  const selected: Selection[] = [];
  const toggled: string[] = [];
  const base: Parameters<typeof databaseTreeRows>[0] = {
    graph,
    grouping: { enabled: false, rules: [] },
    hiddenGroups: new Set(),
    onToggleGroup: (key) => toggled.push(key),
    schema: "public",
    selection: { kind: "database" },
    onSelect: (selection) => selected.push(selection),
    search: "",
    type: "all",
    closedSections: new Set(),
    expanded: new Set(["1"]),
    searchCollapsed: new Set(),
    toggle: (key) => toggled.push(key),
    toggleFolder: (key) => toggled.push(key),
    toggleSection: (key) => toggled.push(key),
  };
  for (const [type, expected] of [
    ["view", "view"],
    ["materialized view", "materialized"],
  ] as const) {
    const rows = databaseTreeRows({ ...base, type });
    assert.deepEqual(
      rows
        .filter((row) => row.selection?.kind === "table")
        .map((row) =>
          row.selection && "tableId" in row.selection
            ? row.selection.tableId
            : "",
        ),
      [expected],
    );
    assert.ok(
      rows.some(
        (row) => row.icon === (type === "view" ? "view" : "materializedView"),
      ),
    );
  }
  const search = databaseTreeRows({
    ...base,
    search: "owner_id",
    type: "column",
  });
  assert.equal(
    search.some(
      (row) =>
        row.selection?.kind === "column" && row.selection.column === "id",
    ),
    false,
  );
  assert.equal(
    search.some(
      (row) =>
        row.selection?.kind === "column" && row.selection.column === "owner_id",
    ),
    true,
  );
  const indexSelection = {
    kind: "index",
    tableId: "1",
    objectId: "idx",
  } as const;
  const indexes = databaseTreeRows({
    ...base,
    type: "index",
    selection: indexSelection,
  });
  assert.ok(indexes.some((row) => row.key === selectionKey(indexSelection)));
  indexes.find((row) => row.key === "table:1:index")?.toggle?.();
  assert.deepEqual(selected.at(-1), { kind: "table", tableId: "1" });
  const columns = databaseTreeRows({
    ...base,
    selection: { kind: "column", tableId: "1", column: "id" },
  });
  columns.find((row) => row.key === "table:1")?.toggle?.();
  assert.deepEqual(selected.at(-1), { kind: "table", tableId: "1" });
  assert.ok(toggled.includes("table:1:index"));
  const groupedColumns = databaseTreeRows({
    ...base,
    grouping,
    selection: { kind: "column", tableId: "1", column: "id" },
  });
  assert.equal(
    groupedColumns.find((row) => row.key === "column:1:id")?.level,
    4,
  );
  const groupedIndexes = databaseTreeRows({
    ...base,
    grouping,
    selection: indexSelection,
  });
  assert.equal(
    groupedIndexes.find((row) => row.key === "index:1:idx")?.level,
    5,
  );
  const indexSearch = databaseTreeRows({ ...base, search: "account_idx" });
  assert.ok(indexSearch.some((row) => row.key === "index:1:idx"));
  assert.ok(!indexSearch.some((row) => row.key === "constraint:1:check"));
  const closed = databaseTreeRows({
    ...base,
    closedSections: new Set(["database", "views", "materialized-views"]),
  });
  assert.equal(
    closed.some((row) => row.selection?.kind === "table"),
    false,
  );
  const collapsedSearch = databaseTreeRows({
    ...base,
    search: "account",
    searchCollapsed: new Set(["1", "table:1:index"]),
  });
  assert.equal(
    collapsedSearch.some((row) => row.key === "column:1:id"),
    false,
  );
});

test("tree principal, permission and catalog folders return selection to the database when their selected branch closes", () => {
  const graph = richGraph();
  const role = graph.access.roles[0];
  const object = graph.access.objects[0];
  assert.ok(role);
  assert.ok(object);
  graph.access.roles.push({
    ...role,
    id: "locked",
    name: "Locked",
    canLogin: false,
    isRole: false,
  });
  graph.access.objects.push(
    { ...object, id: "global", name: "Global", tableId: null, schema: null },
    { ...object, id: "missing", name: "Detached", tableId: "missing" },
    { ...object, id: "column", name: "accounts.id", column: "id" },
  );
  const selected: Selection[] = [];
  const base: Parameters<typeof databaseTreeRows>[0] = {
    graph,
    grouping,
    hiddenGroups: new Set(),
    onToggleGroup: () => {},
    schema: "",
    selection: { kind: "database" },
    onSelect: (selection) => selected.push(selection),
    search: "",
    type: "all",
    closedSections: new Set(),
    expanded: new Set(),
    searchCollapsed: new Set(),
    toggle: () => {},
    toggleFolder: () => {},
    toggleSection: () => {},
  };
  const principals = databaseTreeRows({
    ...base,
    selection: { kind: "role", roleId: "reader" },
  });
  assert.equal(
    principals.find((row) => row.key === "role:locked")?.tooltip,
    "Locked account",
  );
  principals.find((row) => row.key === "users")?.toggle?.();
  principals
    .find(
      (row) => row.key.startsWith("users:group:") && row.label === "Readers",
    )
    ?.toggle?.();
  assert.equal(
    selected.filter((selection) => selection.kind === "database").length,
    2,
  );
  const permissions = databaseTreeRows({
    ...base,
    selection: { kind: "permission", objectId: "object" },
  });
  assert.equal(
    permissions.find((row) => row.key === "permission:missing")?.label,
    "Detached",
  );
  assert.equal(
    permissions.find((row) => row.key === "permission:global")?.label,
    "Global",
  );
  assert.equal(
    permissions.find((row) => row.key === "permission:column")?.label,
    "s.id",
  );
  permissions.find((row) => row.key === "permissions")?.toggle?.();
  const objects = databaseTreeRows({
    ...base,
    selection: { kind: "object", objectId: "policy" },
  });
  assert.ok(objects.some((row) => row.key === "object:policy"));
  objects.find((row) => row.key === "objects:policy")?.toggle?.();
  assert.deepEqual(selected.at(-1), { kind: "database" });
  assert.equal(
    databaseTreeRows({ ...base, type: "policy", schema: "elsewhere" }).some(
      (row) => row.key === "object:policy",
    ),
    false,
  );
});

test("routing fails cleanly when trapped and label placement accepts degenerate and vertical routes", () => {
  const trapped = orthogonalRoute(
    { x: 0, y: 0 },
    { x: 100, y: 100 },
    [{ x: -100, y: -100, width: 400, height: 400 }],
    0,
  );
  assert.deepEqual(trapped, []);
  assert.equal(routeLabel([{ x: 0, y: 0 }], [], []), undefined);
  const repeated = routeLabel(
    [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ],
    [],
    [],
  );
  assert.ok(repeated);
  const occupied = [{ x: -300, y: 0, width: 600, height: 200 }];
  const label = routeLabel(
    [
      { x: 0, y: 0 },
      { x: 0, y: 200 },
    ],
    [],
    occupied,
    "A vertical relationship",
  );
  assert.ok(label);
  assert.ok(label.anchor);
  const blockedConnector = routeLabel(
    [
      { x: 0, y: 0 },
      { x: 0, y: 200 },
    ],
    [{ x: -30, y: -500, width: 20, height: 1000 }],
    [],
    "Keep the connector outside a card",
  );
  assert.ok(blockedConnector?.anchor);
  assert.ok(blockedConnector.x > 0);
});

test("schema-valid empty principal identifiers remain isolated and do not fabricate a membership highlight", () => {
  const graph = richGraph();
  const reader = graph.access.roles[0];
  assert.ok(reader);
  reader.id = "";
  reader.usableRoleIds = ["", "readers"];
  graph.access.effectiveRoleId = "";
  graph.access.memberships = [
    {
      memberId: "",
      roleId: "readers",
      grantorId: "admin",
      adminOption: false,
      inheritOption: true,
    },
  ];
  const valid = graphSchema.parse(graph);
  const model = accessCanvasModel(valid, { kind: "role", roleId: "" });
  assert.ok(
    model.nodes.some(
      (node) =>
        node.data.selection.kind === "role" &&
        node.data.selection.roleId === "",
    ),
  );
  assert.equal(
    new Set(model.nodes.map((node) => node.id)).size,
    model.nodes.length,
  );
  assert.ok(
    model.edges.some(
      (edge) => edge.data?.fullLabel === "Member of" && !edge.data.highlighted,
    ),
  );
  assert.ok(
    model.edges.some(
      (edge) =>
        edge.data?.fullLabel.includes("SELECT") && edge.data.highlighted,
    ),
  );
});

test("PostgreSQL membership paths use role inheritance when per-membership inheritance is absent", () => {
  const graph = richGraph();
  const reader = graph.access.roles[0];
  assert.ok(reader);
  graph.access.memberships = [
    {
      memberId: "reader",
      roleId: "readers",
      grantorId: "admin",
      adminOption: false,
    },
  ];
  reader.inherit = true;
  const inherited = accessCanvasModel(graph, {
    kind: "role",
    roleId: "reader",
  });
  assert.ok(
    inherited.edges.some(
      (edge) => edge.data?.fullLabel === "Member of" && edge.data.highlighted,
    ),
  );
  reader.inherit = false;
  const blocked = accessCanvasModel(graph, { kind: "role", roleId: "reader" });
  assert.ok(
    blocked.edges.some(
      (edge) => edge.data?.fullLabel === "Member of" && !edge.data.highlighted,
    ),
  );
});

test("temporarily overlapping access cards retain their edge without forcing an overlapping label", () => {
  const graph = richGraph();
  const model = accessCanvasModel(graph, { kind: "database" });
  const edge = model.edges.find((item) => item.data?.fullLabel === "Member of");
  assert.ok(edge);
  const source = model.nodes.find((node) => node.id === edge.source);
  const target = model.nodes.find((node) => node.id === edge.target);
  assert.ok(source);
  assert.ok(target);
  const nodes = [
    { ...source, position: { x: 0, y: 0 } },
    { ...target, position: { x: 100, y: 0 } },
  ];
  const routed = routeAccessEdges(nodes, [edge])[0];
  assert.ok(routed);
  assert.equal(routed.id, edge.id);
  assert.deepEqual(routed.data?.route, []);
  assert.equal(routed.data?.labelBox, undefined);
});
