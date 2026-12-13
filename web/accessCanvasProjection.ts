import { MarkerType } from "@xyflow/react";
import { compareGraphKeys } from "./graphOrdering.js";
import type { DatabaseGraph } from "../shared/contracts/graph.js";
import type {
  DatabaseRole,
  PermissionGrant,
  AccessObject,
} from "../shared/contracts/access.js";
import type {
  AccessNode,
  AccessEdge,
  AccessPathState,
  Memberships,
  PathMarks,
  GrantGroup,
} from "./accessCanvasTypes.js";
import {
  ACCESS_WIDTH,
  ACCESS_HEIGHT,
  accessRoleNodeId,
  accessObjectNodeId,
  publicId,
} from "./accessCanvasTypes.js";
import { membershipKey } from "./accessPathAnalysis.js";
import { selectionKey } from "./selection.js";
import { isDatabaseUser, isDatabaseRole } from "./access.js";
function roleKind(role: DatabaseRole) {
  if (!isDatabaseRole(role)) return "User";
  return isDatabaseUser(role) ? "User and role" : "Role";
}
function roleSummary(role: DatabaseRole) {
  if (role.accountLocked === true) return "Account locked";
  return isDatabaseRole(role) ? "Role membership" : "Database account";
}
export function roleAccessNode(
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
export function publicAccessNode(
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
export function objectAccessNode(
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
export function accessEdges(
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
