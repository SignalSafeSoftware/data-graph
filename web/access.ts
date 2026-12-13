import type {
  DatabaseRole,
  PermissionGrant,
} from "../shared/contracts/access.js";
import type { DatabaseGraph } from "../shared/contracts/graph.js";
export function applicableGrants(
  graph: DatabaseGraph,
  roleId: string,
): { grant: PermissionGrant; via: "Direct" | "Inherited" | "PUBLIC" }[] {
  const role = graph.access.roles.find((item) => item.id === roleId);
  if (!role) return [];
  return graph.access.grants.flatMap<{
    grant: PermissionGrant;
    via: "Direct" | "Inherited" | "PUBLIC";
  }>((grant) => {
    if (grant.granteeId === null) return [{ grant, via: "PUBLIC" }];
    if (grant.granteeId === roleId) return [{ grant, via: "Direct" }];
    if (role.usableRoleIds.includes(grant.granteeId))
      return [{ grant, via: "Inherited" }];
    return [];
  });
}
export function roleName(graph: DatabaseGraph, id: string | null): string {
  return id === null
    ? "PUBLIC"
    : (graph.access.roles.find((role) => role.id === id)?.name ??
        "Unknown role");
}

export function filterAccess(
  graph: DatabaseGraph,
  relationIds: ReadonlySet<string>,
  showAuxiliary: boolean,
) {
  const objects = graph.access.objects.filter(
    (object) =>
      (!object.tableId || relationIds.has(object.tableId)) &&
      (showAuxiliary ||
        !object.schema ||
        (object.schema !== "archive" && !object.schema.endsWith("_archive"))),
  );
  if (objects.length === graph.access.objects.length) return graph.access;
  const ids = new Set(objects.map((object) => object.id));
  return {
    ...graph.access,
    objects,
    grants: graph.access.grants.filter((grant) => ids.has(grant.objectId)),
    effectivePrivileges: graph.access.effectivePrivileges.filter((item) =>
      ids.has(item.objectId),
    ),
  };
}

export function isDatabaseRole(role: DatabaseRole) {
  return role.isRole ?? !role.canLogin;
}
export function isDatabaseUser(role: DatabaseRole) {
  return !isDatabaseRole(role) || role.canLogin === true;
}
