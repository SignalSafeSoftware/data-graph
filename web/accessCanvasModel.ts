import dagre from "@dagrejs/dagre";
import { compareGraphKeys } from "./graphOrdering.js";
import { MarkerType } from "@xyflow/react";
import type { Node, Edge } from "@xyflow/react";
import type {
  DatabaseGraph,
  PermissionGrant,
  DatabaseRole,
  AccessObject,
} from "../shared/contracts.js";
import { analyzeMysqlPermission } from "../shared/mysqlPermissionAnalysis.js";
import { isDatabaseRole, isDatabaseUser } from "./access.js";
import { membershipPath } from "./accessAnalysis.js";
import type { Selection } from "./selection.js";
import { selectionKey } from "./selection.js";
import type { SchemaIconKind } from "./SchemaIcon.js";
import type { Point, RouteLabel, Obstacle } from "./routing.js";
import { orthogonalRoute, routeLabel, routingPort } from "./routing.js";
export type AccessPathState =
  "active" | "inactive" | "restricted" | "unknown" | "normal";
export type AccessNode = Node<
  {
    label: string;
    fullLabel?: string;
    groupKey?: string;
    kind: string;
    icon: SchemaIconKind;
    selection: Selection;
    summary: string[];
    pathState: AccessPathState;
    dimmed: boolean;
    key: string;
  },
  "access"
>;
export type AccessEdge = Edge<
  {
    label: string;
    pathState: AccessPathState;
    highlighted: boolean;
    fullLabel: string;
    route?: Point[];
    labelBox?: RouteLabel;
  },
  "access"
>;
export const ACCESS_WIDTH = 300,
  ACCESS_HEIGHT = 142;
export const accessRoleNodeId = (id: string) =>
  JSON.stringify(["access", "role", id]);
export const accessObjectNodeId = (id: string) =>
  JSON.stringify(["access", "permission", id]);
const publicId = "access:public";
export interface AccessModel {
  nodes: AccessNode[];
  edges: AccessEdge[];
  context: string;
  limited: boolean;
}
function membershipKey(member: string, role: string) {
  return JSON.stringify(["membership", member, role]);
}
function grantState(
  graph: DatabaseGraph,
  grant: PermissionGrant,
  roleId: string,
): AccessPathState {
  if (graph.connection.adapter === "mysql") {
    const result = analyzeMysqlPermission(
      graph.access,
      roleId,
      grant.objectId,
      grant.privilege,
      roleId === graph.access.effectiveRoleId ? "session" : "defaults",
    );
    const reason = result.reasons.find(
      (reason) => reason.grant.id === grant.id,
    );
    if (!reason) return "normal";
    return reason.state === "active" && result.status !== "allowed"
      ? "unknown"
      : reason.state;
  }
  const role = graph.access.roles.find((role) => role.id === roleId);
  if (
    grant.granteeId === null ||
    grant.granteeId === roleId ||
    role?.usableRoleIds.includes(grant.granteeId)
  )
    return "active";
  if (grant.granteeId && membershipPath(graph, roleId, grant.granteeId))
    return "inactive";
  return "normal";
}
function activeMembershipPath(
  graph: DatabaseGraph,
  from: string,
  to: string,
): string[] | null {
  if (graph.connection.adapter === "mysql")
    return membershipPath(graph, from, to);
  const usable = new Set(
    graph.access.roles.find((role) => role.id === from)?.usableRoleIds ?? [],
  );
  const queue = [[from]],
    seen = new Set([from]);
  for (const path of queue) {
    const last = path.at(-1);
    if (last === to) return path;
    for (const edge of graph.access.memberships) {
      if (
        edge.memberId !== last ||
        seen.has(edge.roleId) ||
        !usable.has(edge.roleId)
      )
        continue;
      const member = graph.access.roles.find(
        (role) => role.id === edge.memberId,
      );
      if (!(edge.inheritOption ?? member?.inherit ?? false)) continue;
      seen.add(edge.roleId);
      queue.push([...path, edge.roleId]);
    }
  }
  return null;
}
const priority: Record<AccessPathState, number> = {
  normal: 0,
  inactive: 1,
  unknown: 2,
  restricted: 3,
  active: 4,
};
function stronger(a: AccessPathState, b: AccessPathState) {
  return priority[a] >= priority[b] ? a : b;
}
interface GrantGroup {
  source: string;
  target: string;
  grants: PermissionGrant[];
}
interface PathMarks {
  edges: Map<string, AccessPathState>;
  nodes: Map<string, AccessPathState>;
}
type Memberships = DatabaseGraph["access"]["memberships"];
type Focus = { userId: string; activeOnly?: boolean };
function selectedAccessRole(
  graph: DatabaseGraph,
  selection: Selection,
  focus?: Focus,
) {
  if (focus)
    return graph.access.roles.find(
      (role) => role.id === focus.userId && isDatabaseUser(role),
    );
  if (selection.kind === "role")
    return graph.access.roles.find((role) => role.id === selection.roleId);
  return undefined;
}
function groupedAccessGrants(grants: PermissionGrant[]) {
  const grouped = new Map<string, GrantGroup>();
  for (const grant of grants) {
    const source =
      grant.granteeId === null ? publicId : accessRoleNodeId(grant.granteeId);
    const target = accessObjectNodeId(grant.objectId);
    const id = JSON.stringify(["grant", source, target]);
    const entry = grouped.get(id) ?? { source, target, grants: [] };
    entry.grants.push(grant);
    grouped.set(id, entry);
  }
  return grouped;
}
function markAccessNode(marks: PathMarks, id: string, state: AccessPathState) {
  marks.nodes.set(id, stronger(marks.nodes.get(id) ?? "normal", state));
}
function markMembershipPath(
  marks: PathMarks,
  path: string[] | null,
  state: AccessPathState,
) {
  if (!path) return;
  for (let index = 1; index < path.length; index++) {
    const from = path[index - 1],
      to = path[index];
    if (!from || !to) continue;
    const key = membershipKey(from, to);
    marks.edges.set(key, stronger(marks.edges.get(key) ?? "normal", state));
    markAccessNode(marks, accessRoleNodeId(from), state);
    markAccessNode(marks, accessRoleNodeId(to), state);
  }
}
function traceAccessPaths(
  graph: DatabaseGraph,
  grouped: Map<string, GrantGroup>,
  role: DatabaseRole | undefined,
): PathMarks {
  const marks: PathMarks = { edges: new Map(), nodes: new Map() };
  if (!role) return marks;
  for (const [id, entry] of grouped) {
    for (const grant of entry.grants) {
      const state = grantState(graph, grant, role.id);
      if (state === "normal") continue;
      marks.edges.set(id, stronger(marks.edges.get(id) ?? "normal", state));
      markAccessNode(marks, entry.source, state);
      markAccessNode(marks, entry.target, state);
      if (!grant.granteeId) continue;
      const path =
        state === "active"
          ? activeMembershipPath(graph, role.id, grant.granteeId)
          : membershipPath(graph, role.id, grant.granteeId);
      markMembershipPath(marks, path, state);
    }
  }
  return marks;
}
function roleKind(role: DatabaseRole) {
  if (!isDatabaseRole(role)) return "User";
  return isDatabaseUser(role) ? "User and role" : "Role";
}
function roleSummary(role: DatabaseRole) {
  if (role.accountLocked === true) return "Account locked";
  return isDatabaseRole(role) ? "Role membership" : "Database account";
}
function roleAccessNode(
  role: DatabaseRole,
  memberships: Memberships,
  grants: PermissionGrant[],
  activeSelection: string,
  marks: PathMarks,
  selectedRole: DatabaseRole | undefined,
): AccessNode {
  const id = accessRoleNodeId(role.id),
    isRole = isDatabaseRole(role);
  return {
    id,
    type: "access",
    ariaLabel: (isRole ? "Role: " : "User: ") + role.name,
    position: { x: 0, y: 0 },
    width: ACCESS_WIDTH,
    height: ACCESS_HEIGHT,
    selected:
      activeSelection === selectionKey({ kind: "role", roleId: role.id }),
    data: {
      label: role.name,
      kind: roleKind(role),
      icon: isRole ? "role" : "user",
      selection: { kind: "role", roleId: role.id },
      summary: [
        roleSummary(role),
        `${memberships.filter((edge) => edge.memberId === role.id).length} memberships · ${grants.filter((grant) => grant.granteeId === role.id).length} declared grants`,
      ],
      pathState: marks.nodes.get(id) ?? "normal",
      dimmed:
        !!selectedRole && role.id !== selectedRole.id && !marks.nodes.has(id),
      key: JSON.stringify(["principal", role.name]),
    },
  };
}
function publicAccessNode(
  marks: PathMarks,
  selectedRole: DatabaseRole | undefined,
): AccessNode {
  return {
    id: publicId,
    type: "access",
    position: { x: 0, y: 0 },
    width: ACCESS_WIDTH,
    height: ACCESS_HEIGHT,
    data: {
      label: "PUBLIC",
      kind: "All accounts",
      icon: "role",
      selection: { kind: "permissions" },
      summary: [
        "Implicit public grants",
        "Applies without explicit membership",
      ],
      pathState: marks.nodes.get(publicId) ?? "normal",
      dimmed: !!selectedRole && !marks.nodes.has(publicId),
      key: publicId,
    },
  };
}
function objectAccessNode(
  graph: DatabaseGraph,
  object: AccessObject,
  grants: PermissionGrant[],
  activeSelection: string,
  marks: PathMarks,
  selectedRole: DatabaseRole | undefined,
): AccessNode {
  const id = accessObjectNodeId(object.id);
  const privileges = [
    ...new Set(
      grants
        .filter((grant) => grant.objectId === object.id)
        .map((grant) => grant.privilege),
    ),
  ].sort(compareGraphKeys);
  return {
    id,
    type: "access",
    position: { x: 0, y: 0 },
    width: ACCESS_WIDTH,
    height: ACCESS_HEIGHT,
    selected:
      activeSelection ===
      selectionKey({ kind: "permission", objectId: object.id }),
    data: {
      label: object.name,
      kind: object.kind + " permissions",
      icon: "permission",
      selection: { kind: "permission", objectId: object.id },
      summary: [
        privileges.length
          ? privileges.join(", ")
          : "No explicit grants in visible metadata",
        object.kind === "server" &&
        graph.access.mysqlAnalysis?.restrictions.length
          ? "Global grants can have database exceptions"
          : "Select for permission properties",
      ],
      pathState: marks.nodes.get(id) ?? "normal",
      dimmed: !!selectedRole && !marks.nodes.has(id),
      key: JSON.stringify([
        "permission",
        object.kind,
        object.schema,
        object.name,
        object.column,
      ]),
    },
  };
}
function edgeStroke(state: AccessPathState) {
  if (state === "active") return "var(--bs-primary)";
  if (state === "unknown" || state === "restricted")
    return "var(--bs-warning-text-emphasis)";
  return "var(--bs-body-color)";
}
function edgeOpacity(
  state: AccessPathState,
  selectedRole: DatabaseRole | undefined,
) {
  if (selectedRole && state === "normal") return 0.15;
  return state === "inactive" ? 0.55 : 1;
}
function accessEdge(
  id: string,
  source: string,
  target: string,
  fullLabel: string,
  marks: PathMarks,
  selectedRole: DatabaseRole | undefined,
): AccessEdge {
  const privileges = fullLabel.split(", ");
  const label =
    privileges.length > 4
      ? privileges.slice(0, 3).join(", ") +
        ` · ${privileges.length - 3} more privileges`
      : fullLabel;
  const state = marks.edges.get(id) ?? "normal",
    highlighted = state === "active";
  return {
    id,
    source,
    target,
    type: "access",
    sourceHandle: "out",
    targetHandle: "in",
    markerEnd: { type: MarkerType.ArrowClosed, width: 15, height: 15 },
    ariaLabel: fullLabel + " · " + state,
    data: { label, fullLabel, pathState: state, highlighted },
    style: {
      stroke: edgeStroke(state),
      strokeWidth: highlighted ? 2.8 : 1.6,
      strokeDasharray: ["inactive", "unknown", "restricted"].includes(state)
        ? "7 5"
        : undefined,
      opacity: edgeOpacity(state, selectedRole),
    },
  };
}
function accessEdges(
  memberships: Memberships,
  grouped: Map<string, GrantGroup>,
  marks: PathMarks,
  selectedRole: DatabaseRole | undefined,
) {
  const edges: AccessEdge[] = [],
    seen = new Set<string>();
  for (const membership of memberships) {
    const id = membershipKey(membership.memberId, membership.roleId);
    if (seen.has(id)) continue;
    seen.add(id);
    edges.push(
      accessEdge(
        id,
        accessRoleNodeId(membership.memberId),
        accessRoleNodeId(membership.roleId),
        "Member of",
        marks,
        selectedRole,
      ),
    );
  }
  for (const [id, entry] of grouped) {
    const label = [
      ...new Set(
        entry.grants.map(
          (grant) =>
            grant.privilege + (grant.grantable ? " (grant option)" : ""),
        ),
      ),
    ]
      .sort(compareGraphKeys)
      .join(", ");
    edges.push(
      accessEdge(id, entry.source, entry.target, label, marks, selectedRole),
    );
  }
  return edges;
}
function focusedAccessModel(
  nodes: AccessNode[],
  edges: AccessEdge[],
  selectedRole: DatabaseRole | undefined,
) {
  const retainedEdges = selectedRole
    ? edges.filter((edge) => edge.data?.pathState !== "normal")
    : [];
  const retainedIds = new Set(
    retainedEdges.flatMap((edge) => [edge.source, edge.target]),
  );
  if (selectedRole) retainedIds.add(accessRoleNodeId(selectedRole.id));
  return {
    nodes: nodes.filter((node) => retainedIds.has(node.id)),
    edges: retainedEdges,
  };
}
function layoutAccessNodes(nodes: AccessNode[], edges: AccessEdge[]) {
  const layout = new dagre.graphlib.Graph({ multigraph: true });
  layout.setGraph({
    rankdir: "LR",
    nodesep: 100,
    ranksep: 260,
    marginx: 50,
    marginy: 50,
  });
  layout.setDefaultEdgeLabel(() => ({}));
  for (const node of nodes)
    layout.setNode(node.id, { width: ACCESS_WIDTH, height: ACCESS_HEIGHT });
  for (const edge of edges)
    layout.setEdge(edge.source, edge.target, {}, edge.id);
  dagre.layout(layout);
  for (const node of nodes) {
    const point = layout.node(node.id);
    node.position = {
      x: point.x - ACCESS_WIDTH / 2,
      y: point.y - ACCESS_HEIGHT / 2,
    };
  }
}
function accessRoleContext(
  graph: DatabaseGraph,
  selectedRole: DatabaseRole | undefined,
) {
  if (!selectedRole) return "Select a user to trace inherited access";
  if (graph.connection.adapter !== "mysql")
    return "Declared grants through immediately usable PostgreSQL roles · ownership, superuser and row policies still apply";
  if (selectedRole.id === graph.access.effectiveRoleId)
    return "Current connected session";
  if (selectedRole.isRole && selectedRole.canLogin !== true)
    return "Role contents";
  return "Login defaults · not another live session";
}
function accessContext(
  graph: DatabaseGraph,
  selectedRole: DatabaseRole | undefined,
  focus?: Focus,
) {
  const context = accessRoleContext(graph, selectedRole);
  if (!focus) return context;
  if (!selectedRole)
    return "Select a user in the tree to show their access paths";
  return `Paths for ${selectedRole.name}${focus.activeOnly ? " · Active paths only" : ""} · ${context}`;
}
export function accessCanvasModel(
  graph: DatabaseGraph,
  selection: Selection,
  schema = "",
  focus?: Focus,
): AccessModel {
  const selectedRole = selectedAccessRole(graph, selection, focus);
  const roles = graph.access.roles.filter(
    (role) =>
      (isDatabaseUser(role) && graph.provider.capabilities.users) ||
      (isDatabaseRole(role) && graph.provider.capabilities.roles),
  );
  const roleIds = new Set(roles.map((role) => role.id));
  const objects = graph.provider.capabilities.permissions
    ? graph.access.objects.filter(
        (object) =>
          !schema ||
          object.schema === schema ||
          object.kind === "server" ||
          object.kind === "database",
      )
    : [];
  const objectIds = new Set(objects.map((object) => object.id));
  const grants = graph.access.grants.filter(
    (grant) =>
      objectIds.has(grant.objectId) &&
      (grant.granteeId === null || roleIds.has(grant.granteeId)),
  );
  const visibleGrants = focus?.activeOnly
    ? grants.filter(
        (grant) =>
          selectedRole &&
          grantState(graph, grant, selectedRole.id) === "active",
      )
    : grants;
  const memberships = graph.provider.capabilities.memberships
    ? graph.access.memberships.filter(
        (edge) => roleIds.has(edge.memberId) && roleIds.has(edge.roleId),
      )
    : [];
  const grouped = groupedAccessGrants(visibleGrants),
    marks = traceAccessPaths(graph, grouped, selectedRole);
  const activeSelection = selectionKey(selection);
  const nodes = roles.map((role) =>
    roleAccessNode(
      role,
      memberships,
      visibleGrants,
      activeSelection,
      marks,
      selectedRole,
    ),
  );
  if (visibleGrants.some((grant) => grant.granteeId === null))
    nodes.push(publicAccessNode(marks, selectedRole));
  nodes.push(
    ...objects.map((object) =>
      objectAccessNode(
        graph,
        object,
        visibleGrants,
        activeSelection,
        marks,
        selectedRole,
      ),
    ),
  );
  const edges = accessEdges(memberships, grouped, marks, selectedRole);
  const model = focus
    ? focusedAccessModel(nodes, edges, selectedRole)
    : { nodes, edges };
  layoutAccessNodes(model.nodes, model.edges);
  return {
    ...model,
    context: accessContext(graph, selectedRole, focus),
    limited:
      graph.connection.adapter === "mysql" &&
      !graph.access.mysqlAnalysis?.grantsComplete,
  };
}
export function routeAccessEdges(
  nodes: AccessNode[],
  edges: AccessEdge[],
): AccessEdge[] {
  const visibleNodes = nodes.filter((node) => !node.hidden);
  const byId = new Map(visibleNodes.map((node) => [node.id, node]));
  const obstacles: Obstacle[] = visibleNodes.map((node) => ({
    x: node.position.x,
    y: node.position.y,
    width: ACCESS_WIDTH,
    height: ACCESS_HEIGHT,
  }));
  const labels: Obstacle[] = [],
    congestion = new Map<string, number>();
  return edges.map((edge, index) => {
    const source = byId.get(edge.source),
      target = byId.get(edge.target);
    if (!source || !target || !edge.data) return edge;
    const start = {
        x: source.position.x + ACCESS_WIDTH,
        y: source.position.y + ACCESS_HEIGHT / 2,
      },
      end = { x: target.position.x, y: target.position.y + ACCESS_HEIGHT / 2 };
    const sourcePort = routingPort(start, "right", obstacles, index),
      targetPort = routingPort(end, "left", obstacles, index);
    const route = orthogonalRoute(
      sourcePort,
      targetPort,
      obstacles,
      index,
      congestion,
    );
    const points = [start, sourcePort, ...route, targetPort, end];
    const labelBox = routeLabel(points, obstacles, labels, edge.data.label);
    return {
      ...edge,
      data: { ...edge.data, route, ...(labelBox ? { labelBox } : {}) },
    };
  });
}
