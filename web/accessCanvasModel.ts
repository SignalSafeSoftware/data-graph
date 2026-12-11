import dagre from "@dagrejs/dagre";
import { MarkerType } from "@xyflow/react";
import type { Node, Edge } from "@xyflow/react";
import type { DatabaseGraph, PermissionGrant } from "../shared/contracts.js";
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
export function accessCanvasModel(
  graph: DatabaseGraph,
  selection: Selection,
  schema = "",
  focus?: { userId: string; activeOnly?: boolean },
): AccessModel {
  const selectedRole = focus
    ? graph.access.roles.find(
        (role) => role.id === focus.userId && isDatabaseUser(role),
      )
    : selection.kind === "role"
      ? graph.access.roles.find((role) => role.id === selection.roleId)
      : undefined;
  const roleIds = new Set(
    graph.access.roles
      .filter(
        (role) =>
          (isDatabaseUser(role) && graph.provider.capabilities.users) ||
          (isDatabaseRole(role) && graph.provider.capabilities.roles),
      )
      .map((role) => role.id),
  );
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
  const edgeStates = new Map<string, AccessPathState>(),
    nodeStates = new Map<string, AccessPathState>();
  const mark = (id: string, state: AccessPathState) =>
    nodeStates.set(id, stronger(nodeStates.get(id) ?? "normal", state));
  const grouped = new Map<
    string,
    { source: string; target: string; grants: PermissionGrant[] }
  >();
  for (const grant of visibleGrants) {
    const source =
        grant.granteeId === null ? publicId : accessRoleNodeId(grant.granteeId),
      target = accessObjectNodeId(grant.objectId),
      id = JSON.stringify(["grant", source, target]);
    const entry = grouped.get(id) ?? { source, target, grants: [] };
    entry.grants.push(grant);
    grouped.set(id, entry);
    if (!selectedRole) continue;
    const state = grantState(graph, grant, selectedRole.id);
    if (state === "normal") continue;
    edgeStates.set(id, stronger(edgeStates.get(id) ?? "normal", state));
    mark(source, state);
    mark(target, state);
    if (grant.granteeId) {
      const path =
        state === "active"
          ? activeMembershipPath(graph, selectedRole.id, grant.granteeId)
          : membershipPath(graph, selectedRole.id, grant.granteeId);
      if (path)
        for (let i = 1; i < path.length; i++) {
          const from = path[i - 1],
            to = path[i];
          if (from && to) {
            const key = membershipKey(from, to);
            edgeStates.set(
              key,
              stronger(edgeStates.get(key) ?? "normal", state),
            );
            mark(accessRoleNodeId(from), state);
            mark(accessRoleNodeId(to), state);
          }
        }
    }
  }
  const activeSelection = selectionKey(selection);
  const nodes: AccessNode[] = graph.access.roles
    .filter((role) => roleIds.has(role.id))
    .map((role) => {
      const id = accessRoleNodeId(role.id),
        isRole = isDatabaseRole(role),
        isUser = isDatabaseUser(role);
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
          kind: isRole && isUser ? "User and role" : isRole ? "Role" : "User",
          icon: isRole ? "role" : "user",
          selection: { kind: "role", roleId: role.id },
          summary: [
            role.accountLocked === true
              ? "Account locked"
              : isRole
                ? "Role membership"
                : "Database account",
            `${memberships.filter((edge) => edge.memberId === role.id).length} memberships · ${visibleGrants.filter((grant) => grant.granteeId === role.id).length} declared grants`,
          ],
          pathState: nodeStates.get(id) ?? "normal",
          dimmed:
            !!selectedRole &&
            role.id !== selectedRole.id &&
            !nodeStates.has(id),
          key: JSON.stringify(["principal", role.name]),
        },
      };
    });
  if (visibleGrants.some((grant) => grant.granteeId === null))
    nodes.push({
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
        pathState: nodeStates.get(publicId) ?? "normal",
        dimmed: !!selectedRole && !nodeStates.has(publicId),
        key: publicId,
      },
    });
  for (const object of objects) {
    const id = accessObjectNodeId(object.id),
      privileges = [
        ...new Set(
          visibleGrants
            .filter((grant) => grant.objectId === object.id)
            .map((grant) => grant.privilege),
        ),
      ].sort();
    nodes.push({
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
        pathState: nodeStates.get(id) ?? "normal",
        dimmed: !!selectedRole && !nodeStates.has(id),
        key: JSON.stringify([
          "permission",
          object.kind,
          object.schema,
          object.name,
          object.column,
        ]),
      },
    });
  }
  const edges: AccessEdge[] = [];
  function edge(id: string, source: string, target: string, fullLabel: string) {
    const privileges = fullLabel.split(", ");
    const label =
      privileges.length > 4
        ? privileges.slice(0, 3).join(", ") +
          ` · ${privileges.length - 3} more privileges`
        : fullLabel;
    const state = edgeStates.get(id) ?? "normal",
      highlighted = state === "active";
    edges.push({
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
        stroke: highlighted
          ? "var(--bs-primary)"
          : state === "unknown" || state === "restricted"
            ? "var(--bs-warning-text-emphasis)"
            : "var(--bs-body-color)",
        strokeWidth: highlighted ? 2.8 : 1.6,
        strokeDasharray:
          state === "inactive" || state === "unknown" || state === "restricted"
            ? "7 5"
            : undefined,
        opacity:
          selectedRole && state === "normal"
            ? 0.15
            : state === "inactive"
              ? 0.55
              : 1,
      },
    });
  }
  const seen = new Set<string>();
  for (const membership of memberships) {
    const id = membershipKey(membership.memberId, membership.roleId);
    if (seen.has(id)) continue;
    seen.add(id);
    edge(
      id,
      accessRoleNodeId(membership.memberId),
      accessRoleNodeId(membership.roleId),
      "Member of",
    );
  }
  for (const [id, entry] of grouped)
    edge(
      id,
      entry.source,
      entry.target,
      [
        ...new Set(
          entry.grants.map(
            (grant) =>
              grant.privilege + (grant.grantable ? " (grant option)" : ""),
          ),
        ),
      ]
        .sort()
        .join(", "),
    );
  if (focus) {
    const retainedEdges = selectedRole
      ? edges.filter((edge) => edge.data?.pathState !== "normal")
      : [];
    const retainedIds = new Set(
      retainedEdges.flatMap((edge) => [edge.source, edge.target]),
    );
    if (selectedRole) retainedIds.add(accessRoleNodeId(selectedRole.id));
    for (let index = nodes.length - 1; index >= 0; index--)
      if (!retainedIds.has(nodes[index]?.id ?? "")) nodes.splice(index, 1);
    edges.splice(0, edges.length, ...retainedEdges);
  }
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
  for (const item of edges)
    layout.setEdge(item.source, item.target, {}, item.id);
  dagre.layout(layout);
  for (const node of nodes) {
    const point = layout.node(node.id);
    node.position = {
      x: point.x - ACCESS_WIDTH / 2,
      y: point.y - ACCESS_HEIGHT / 2,
    };
  }
  const context = selectedRole
    ? graph.connection.adapter === "mysql"
      ? selectedRole.id === graph.access.effectiveRoleId
        ? "Current connected session"
        : selectedRole.isRole && selectedRole.canLogin !== true
          ? "Role contents"
          : "Login defaults · not another live session"
      : "Declared grants through immediately usable PostgreSQL roles · ownership, superuser and row policies still apply"
    : "Select a user to trace inherited access";
  return {
    nodes,
    edges,
    context: focus
      ? selectedRole
        ? `Paths for ${selectedRole.name}${focus.activeOnly ? " · Active paths only" : ""} · ${context}`
        : "Select a user in the tree to show their access paths"
      : context,
    limited:
      graph.connection.adapter === "mysql"
        ? !graph.access.mysqlAnalysis?.grantsComplete
        : false,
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
