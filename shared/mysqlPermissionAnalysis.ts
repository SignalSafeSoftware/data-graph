import type {
  DatabaseAccess,
  PermissionGrant,
  AccessObject,
} from "./contracts.js";
export type MysqlRoleMode = "session" | "defaults" | "none" | "selected";
export interface PermissionReason {
  grant: PermissionGrant;
  path: string[];
  scope: string;
  state: "active" | "inactive" | "restricted" | "unknown";
  detail: string;
}
export interface MysqlPermissionResult {
  status: "allowed" | "not-granted" | "unknown";
  context: string;
  reasons: PermissionReason[];
  notes: string[];
  activeRoleIds: string[];
}
export const MYSQL_OBJECT_PRIVILEGES = [
  "SELECT",
  "INSERT",
  "UPDATE",
  "DELETE",
  "REFERENCES",
  "TRIGGER",
  "CREATE",
  "DROP",
  "ALTER",
  "INDEX",
  "CREATE VIEW",
  "SHOW VIEW",
  "LOCK TABLES",
  "CREATE TEMPORARY TABLES",
  "EVENT",
  "EXECUTE",
] as const;
export function mysqlPrivilegesForObject(object: AccessObject) {
  return object.column
    ? MYSQL_OBJECT_PRIVILEGES.filter((item) =>
        ["SELECT", "INSERT", "UPDATE", "REFERENCES"].includes(item),
      )
    : [...MYSQL_OBJECT_PRIVILEGES];
}
export function rolePaths(access: DatabaseAccess, seeds: string[]) {
  const paths = new Map<string, string[]>();
  const queue = seeds.map((id) => [id]);
  while (queue.length) {
    const path = queue.shift();
    const id = path?.at(-1);
    if (!path || !id || paths.has(id)) continue;
    paths.set(id, path);
    for (const edge of access.memberships)
      if (edge.memberId === id && !paths.has(edge.roleId))
        queue.push([...path, edge.roleId]);
  }
  return paths;
}
export function mysqlSchemaMatches(
  pattern: string,
  database: string,
  literal: boolean,
) {
  if (literal) return pattern === database;
  let expression = "^";
  let escaped = false;
  for (const char of pattern) {
    if (!escaped && char === "\\") {
      escaped = true;
      continue;
    }
    expression +=
      !escaped && char === "%"
        ? ".*"
        : !escaped && char === "_"
          ? "."
          : char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    escaped = false;
  }
  if (escaped) expression += "\\\\";
  return new RegExp(expression + "$", "s").test(database);
}
export function analyzeMysqlPermission(
  access: DatabaseAccess,
  roleId: string,
  objectId: string,
  privilege: string,
  mode: MysqlRoleMode = "session",
  selected: string[] = [],
): MysqlPermissionResult {
  const metadata = access.mysqlAnalysis,
    role = access.roles.find((item) => item.id === roleId),
    object = access.objects.find((item) => item.id === objectId);
  const unknown = (detail: string): MysqlPermissionResult => ({
    status: "unknown",
    context: mode,
    reasons: [],
    notes: [detail],
    activeRoleIds: [],
  });
  if (!metadata || !role || !object)
    return unknown(
      "This snapshot does not contain the metadata needed for effective analysis. Refresh the catalog.",
    );
  if (mode === "session" && roleId !== access.effectiveRoleId)
    return unknown(
      "Another account’s live session roles are not observable. Choose login defaults or a hypothetical role selection.",
    );
  const direct = access.memberships
    .filter((edge) => edge.memberId === roleId)
    .map((edge) => edge.roleId);
  const available = [...new Set([...direct, ...metadata.mandatoryRoleIds])];
  let roots: string[] = [],
    knownContext = true;
  if (mode === "session")
    roots = role.usableRoleIds.filter((id) => id !== roleId);
  if (mode === "defaults") {
    if (role.isRole && role.canLogin !== true) roots = direct;
    else if (metadata.activateAllOnLogin) roots = available;
    else
      roots = metadata.defaults
        .filter((item) => item.memberId === roleId)
        .map((item) => item.roleId);
    knownContext = metadata.defaultsComplete && metadata.membershipsComplete;
  }
  if (mode === "selected") {
    if (selected.some((id) => !available.includes(id)))
      return unknown(
        "A selected role is not known to be directly granted or mandatory for this account.",
      );
    if (metadata.engine === "mariadb" && selected.length > 1)
      return unknown(
        "MariaDB enables one role at a time; choose one root role. Nested roles are included automatically.",
      );
    roots = selected;
  }
  const allPaths = rolePaths(access, [roleId]);
  const enabledPaths = rolePaths(access, roots);
  const active = new Set([roleId, ...enabledPaths.keys()]);
  // ENABLED_ROLES is authoritative for this connection, even with a partial membership catalog.
  if (mode === "session") for (const id of role.usableRoleIds) active.add(id);
  const notes: string[] = [];
  if (!knownContext)
    notes.push(
      "Login defaults or membership metadata are incomplete. Positive direct grants can still be explained; missing grants are inconclusive.",
    );
  if (!metadata.grantsComplete)
    notes.push(
      "The server exposes only part of its grant catalog to this login. Missing grants are inconclusive.",
    );
  const scopeIds = new Set([objectId]);
  for (const candidate of access.objects)
    if (
      candidate.kind === "server" ||
      (candidate.kind === "schema" && candidate.schema === object.schema) ||
      (object.column &&
        candidate.tableId === object.tableId &&
        !candidate.column)
    )
      scopeIds.add(candidate.id);
  const reasons: PermissionReason[] = [];
  for (const grant of access.grants) {
    if (grant.privilege !== privilege || !scopeIds.has(grant.objectId))
      continue;
    const source = access.objects.find((item) => item.id === grant.objectId);
    if (!source) continue;
    const grantee = grant.granteeId;
    const reachable =
      grantee === null ||
      active.has(grantee) ||
      allPaths.has(grantee) ||
      metadata.mandatoryRoleIds.includes(grantee);
    if (!reachable) continue;
    const enabled = grantee === null || active.has(grantee);
    const path =
      grantee === null
        ? []
        : (allPaths.get(grantee) ??
          (grantee === roleId
            ? [roleId]
            : [roleId, ...(enabledPaths.get(grantee) ?? [grantee])]));
    let state: PermissionReason["state"] = enabled ? "active" : "inactive";
    let detail =
      grantee === null
        ? "PUBLIC grant"
        : grantee === roleId
          ? "Direct grant"
          : "Inherited role grant";
    if (!enabled) detail += "; role is not enabled in this context";
    if (
      enabled &&
      source.kind === "server" &&
      object.schema &&
      !metadata.restrictionsComplete
    ) {
      state = "unknown";
      detail += "; global privilege restrictions are unavailable";
    }
    if (
      enabled &&
      source.kind === "server" &&
      object.schema &&
      metadata.restrictions.some(
        (item) =>
          item.roleId === grantee &&
          item.database === object.schema &&
          item.privileges.includes(privilege),
      )
    ) {
      state = "restricted";
      detail += "; partially revoked for this database";
    }
    reasons.push({
      grant,
      path,
      scope:
        source.kind +
        (grant.scopePattern ? " (" + grant.scopePattern + ")" : "") +
        ": " +
        source.name,
      state,
      detail,
    });
  }
  const supported = mysqlPrivilegesForObject(object).some(
    (item) => item === privilege,
  );
  const hasActive = reasons.some((item) => item.state === "active");
  const certain =
    knownContext &&
    metadata.grantsComplete &&
    metadata.membershipsComplete &&
    metadata.restrictionsComplete &&
    supported;
  let status: MysqlPermissionResult["status"] = hasActive
    ? "allowed"
    : certain && !reasons.some((item) => item.state === "unknown")
      ? "not-granted"
      : "unknown";
  if (metadata.engine === "mariadb" && !metadata.restrictionsComplete) {
    status = "unknown";
    notes.push(
      "This server may support deny rules that this adapter cannot inspect; allow/deny conclusions are unavailable.",
    );
  }
  if (!supported) {
    status = "unknown";
    notes.push(
      "This privilege is outside the supported object-privilege calculation.",
    );
  }
  if (
    object.kind === "server" &&
    metadata.restrictions.some(
      (item) => active.has(item.roleId) && item.privileges.includes(privilege),
    )
  )
    notes.push(
      "This global privilege has database exceptions. Select a database, table or column to evaluate those restrictions.",
    );
  if (
    !hasActive &&
    object.tableId &&
    !object.column &&
    access.grants.some(
      (grant) =>
        grant.privilege === privilege &&
        (grant.granteeId === null || active.has(grant.granteeId)) &&
        access.objects.some(
          (item) =>
            item.id === grant.objectId &&
            item.tableId === object.tableId &&
            item.column,
        ),
    )
  )
    notes.push(
      "Column-level grants exist. They do not grant this privilege on the whole table; select the specific column for its explanation.",
    );
  notes.push(
    "Metadata-derived object privileges only, not a test of login or statement execution. View security, proxy authentication, account state and engine rules can still affect an operation.",
  );
  return {
    status,
    context:
      mode === "session"
        ? "Current connected session"
        : mode === "defaults"
          ? role.isRole && role.canLogin !== true
            ? "Role contents"
            : "Login defaults (not another live session)"
          : mode === "none"
            ? "Direct grants only (no roles)"
            : "Hypothetical selected roles",
    reasons,
    notes,
    activeRoleIds: [...active],
  };
}
