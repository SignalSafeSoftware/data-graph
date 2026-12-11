import type { AccessObject, DatabaseGraph } from "../shared/contracts.js";
import { roleName } from "./access.js";
export function membershipPath(
  graph: DatabaseGraph,
  memberId: string,
  roleId: string,
): string[] | null {
  const queue: [[string, string[]], ...[string, string[]][]] = [
    [memberId, [memberId]],
  ];
  const visited = new Set<string>();
  while (queue.length) {
    const entry = queue.shift();
    if (!entry) break;
    const [current, path] = entry;
    if (current === roleId) return path;
    if (visited.has(current)) continue;
    visited.add(current);
    for (const membership of graph.access.memberships)
      if (membership.memberId === current && !visited.has(membership.roleId))
        queue.push([membership.roleId, [...path, membership.roleId]]);
  }
  return null;
}
export function explainAccess(
  graph: DatabaseGraph,
  roleId: string,
  objectId: string,
  privilege: string,
) {
  const role = graph.access.roles.find((item) => item.id === roleId),
    object = graph.access.objects.find((item) => item.id === objectId);
  if (!role || !object) return null;
  const targetIds = accessTargetIds(graph, object, privilege);
  const reasons = graph.access.grants
    .filter(
      (grant) =>
        targetIds.has(grant.objectId) &&
        grant.privilege === privilege &&
        (grant.granteeId === null ||
          grant.granteeId === roleId ||
          role.usableRoleIds.includes(grant.granteeId)),
    )
    .map((grant) => ({
      grant,
      kind: grantKind(grant.granteeId, roleId),
      path: grant.granteeId
        ? (membershipPath(graph, roleId, grant.granteeId)?.map((id) =>
            roleName(graph, id),
          ) ?? [])
        : ["PUBLIC"],
    }));
  const owns =
    object.ownerRoleId === roleId ||
    role.usableRoleIds.includes(object.ownerRoleId);
  const tableObject = object.tableId
    ? graph.access.objects.find(
        (item) => item.tableId === object.tableId && !item.column,
      )
    : undefined;
  const policies = graph.objects.filter(
    (item) =>
      item.kind === "policy" &&
      item.tableId === object.tableId &&
      item.policy &&
      (item.policy.command === "ALL" || item.policy.command === privilege) &&
      item.policy.roleIds.some(
        (id) =>
          id === "PUBLIC" || id === roleId || role.usableRoleIds.includes(id),
      ),
  );
  const effective =
    (graph.access.effectivePrivilegesAuthoritative ??
      graph.connection.adapter === "postgresql") &&
    roleId === graph.access.effectiveRoleId
      ? (graph.access.effectivePrivileges
          .find((item) => item.objectId === objectId)
          ?.privileges.includes(privilege) ?? false)
      : null;
  return {
    role,
    object,
    reasons,
    owns,
    effective,
    superuser: role.superuser === true,
    policies,
    rowSecurity: tableObject?.rowSecurityEnabled ?? false,
    rowSecurityBypassed:
      role.superuser ||
      role.bypassRowSecurity ||
      (owns && !tableObject?.rowSecurityForced),
  };
}

function grantKind(granteeId: string | null, roleId: string) {
  if (granteeId === null) return "PUBLIC";
  return granteeId === roleId ? "Direct" : "Inherited";
}
function accessTargetIds(
  graph: DatabaseGraph,
  object: AccessObject,
  privilege: string,
) {
  const targetIds = new Set([object.id]);
  if (
    object.column &&
    ["SELECT", "INSERT", "UPDATE", "REFERENCES"].includes(privilege)
  ) {
    const table = graph.access.objects.find(
      (item) => item.tableId === object.tableId && !item.column,
    );
    if (table) targetIds.add(table.id);
  }
  if (graph.connection.adapter === "mysql") {
    for (const candidate of graph.access.objects)
      if (
        candidate.kind === "server" ||
        (candidate.kind === "schema" && candidate.schema === object.schema)
      )
        targetIds.add(candidate.id);
  }
  return targetIds;
}
