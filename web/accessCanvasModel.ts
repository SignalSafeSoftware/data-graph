import type { DatabaseGraph } from "../shared/contracts/graph.js";
import type { DatabaseRole } from "../shared/contracts/access.js";
import type { Selection } from "./selection.js";
import { selectionKey } from "./selection.js";
import { isDatabaseUser, isDatabaseRole } from "./access.js";
import type {
  AccessNode,
  AccessEdge,
  AccessModel,
  Focus,
} from "./accessCanvasTypes.js";
import { accessRoleNodeId } from "./accessCanvasTypes.js";
import {
  selectedAccessRole,
  grantState,
  groupedAccessGrants,
  traceAccessPaths,
} from "./accessPathAnalysis.js";
import {
  roleAccessNode,
  publicAccessNode,
  objectAccessNode,
  accessEdges,
} from "./accessCanvasProjection.js";
import { layoutAccessNodes } from "./accessCanvasDagre.js";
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
