import type { DatabaseGraph } from "../shared/contracts/graph.js";
import type {
  PermissionGrant,
  DatabaseRole,
} from "../shared/contracts/access.js";
import type { Selection } from "./selection.js";
import type {
  AccessPathState,
  GrantGroup,
  PathMarks,
  Focus,
} from "./accessCanvasTypes.js";
import {
  publicId,
  accessRoleNodeId,
  accessObjectNodeId,
} from "./accessCanvasTypes.js";
import { analyzeMysqlPermission } from "../shared/mysqlPermissionAnalysis.js";
import { isDatabaseUser } from "./access.js";
import { membershipPath } from "./accessAnalysis.js";
export function membershipKey(member: string, role: string) {
  return JSON.stringify(["membership", member, role]);
}
export function grantState(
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
  role: DatabaseRole,
  to: string,
): string[] | null {
  const from = role.id;
  if (graph.connection.adapter === "mysql")
    return membershipPath(graph, from, to);
  const usable = new Set(role.usableRoleIds);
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
export function selectedAccessRole(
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
export function groupedAccessGrants(grants: PermissionGrant[]) {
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
export function traceAccessPaths(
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
          ? activeMembershipPath(graph, role, grant.granteeId)
          : membershipPath(graph, role.id, grant.granteeId);
      markMembershipPath(marks, path, state);
    }
  }
  return marks;
}
