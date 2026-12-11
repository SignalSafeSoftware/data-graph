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
    if (!escaped && char === "%") expression += ".*";
    else if (!escaped && char === "_") expression += ".";
    else expression += char.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
    escaped = false;
  }
  if (escaped) expression += "\\\\";
  return new RegExp(expression + "$", "s").test(database);
}
type MysqlAnalysis = NonNullable<DatabaseAccess["mysqlAnalysis"]>;
type Role = DatabaseAccess["roles"][number];
function unknownPermission(
  mode: MysqlRoleMode,
  detail: string,
): MysqlPermissionResult {
  return {
    status: "unknown",
    context: mode,
    reasons: [],
    notes: [detail],
    activeRoleIds: [],
  };
}
function roleRoots(
  metadata: MysqlAnalysis,
  role: Role,
  mode: MysqlRoleMode,
  direct: string[],
  available: string[],
  selected: string[],
): string[] {
  if (mode === "session")
    return role.usableRoleIds.filter((id) => id !== role.id);
  if (mode === "selected") return selected;
  if (mode !== "defaults") return [];
  if (role.isRole && role.canLogin !== true) return direct;
  if (metadata.activateAllOnLogin) return available;
  return metadata.defaults
    .filter((item) => item.memberId === role.id)
    .map((item) => item.roleId);
}
function contextName(mode: MysqlRoleMode, role: Role): string {
  switch (mode) {
    case "session":
      return "Current connected session";
    case "defaults":
      return role.isRole && role.canLogin !== true
        ? "Role contents"
        : "Login defaults (not another live session)";
    case "none":
      return "Direct grants only (no roles)";
    case "selected":
      return "Hypothetical selected roles";
  }
}
function selectedRoleError(
  metadata: MysqlAnalysis,
  selected: string[],
  available: string[],
): string | undefined {
  if (selected.some((id) => !available.includes(id)))
    return "A selected role is not known to be directly granted or mandatory for this account.";
  if (metadata.engine === "mariadb" && selected.length > 1)
    return "MariaDB enables one role at a time; choose one root role. Nested roles are included automatically.";
  return undefined;
}
function scopeObjectIds(
  access: DatabaseAccess,
  object: AccessObject,
): Set<string> {
  const ids = new Set([object.id]);
  for (const candidate of access.objects) {
    if (
      candidate.kind === "server" ||
      (candidate.kind === "schema" && candidate.schema === object.schema) ||
      (object.column &&
        candidate.tableId === object.tableId &&
        !candidate.column)
    )
      ids.add(candidate.id);
  }
  return ids;
}
interface PermissionContext {
  access: DatabaseAccess;
  metadata: MysqlAnalysis;
  role: Role;
  object: AccessObject;
  privilege: string;
  active: Set<string>;
  allPaths: Map<string, string[]>;
  enabledPaths: Map<string, string[]>;
}
function grantReachable(
  grantee: string | null,
  context: PermissionContext,
): boolean {
  return (
    grantee === null ||
    context.active.has(grantee) ||
    context.allPaths.has(grantee) ||
    context.metadata.mandatoryRoleIds.includes(grantee)
  );
}
function grantPath(
  grantee: string | null,
  context: PermissionContext,
): string[] {
  if (grantee === null) return [];
  const existing = context.allPaths.get(grantee);
  if (existing) return existing;
  if (grantee === context.role.id) return [context.role.id];
  return [context.role.id, ...(context.enabledPaths.get(grantee) ?? [grantee])];
}
function grantDescription(grantee: string | null, roleId: string): string {
  if (grantee === null) return "PUBLIC grant";
  return grantee === roleId ? "Direct grant" : "Inherited role grant";
}
function grantState(
  grant: PermissionGrant,
  source: AccessObject,
  context: PermissionContext,
) {
  const enabled =
    grant.granteeId === null || context.active.has(grant.granteeId);
  let state: PermissionReason["state"] = enabled ? "active" : "inactive";
  let detail = grantDescription(grant.granteeId, context.role.id);
  if (!enabled) detail += "; role is not enabled in this context";
  if (enabled && source.kind === "server" && context.object.schema) {
    if (!context.metadata.restrictionsComplete) {
      state = "unknown";
      detail += "; global privilege restrictions are unavailable";
    }
    if (
      context.metadata.restrictions.some(
        (item) =>
          item.roleId === grant.granteeId &&
          item.database === context.object.schema &&
          item.privileges.includes(context.privilege),
      )
    ) {
      state = "restricted";
      detail += "; partially revoked for this database";
    }
  }
  return { state, detail };
}
function permissionReasons(context: PermissionContext): PermissionReason[] {
  const scopeIds = scopeObjectIds(context.access, context.object);
  const reasons: PermissionReason[] = [];
  for (const grant of context.access.grants) {
    if (grant.privilege !== context.privilege || !scopeIds.has(grant.objectId))
      continue;
    const source = context.access.objects.find(
      (item) => item.id === grant.objectId,
    );
    if (!source || !grantReachable(grant.granteeId, context)) continue;
    const pattern = grant.scopePattern ? " (" + grant.scopePattern + ")" : "";
    reasons.push({
      grant,
      path: grantPath(grant.granteeId, context),
      scope: source.kind + pattern + ": " + source.name,
      ...grantState(grant, source, context),
    });
  }
  return reasons;
}
function columnGrantExists(context: PermissionContext): boolean {
  return context.access.grants.some(
    (grant) =>
      grant.privilege === context.privilege &&
      (grant.granteeId === null || context.active.has(grant.granteeId)) &&
      context.access.objects.some(
        (item) =>
          item.id === grant.objectId &&
          item.tableId === context.object.tableId &&
          Boolean(item.column),
      ),
  );
}
function globalExceptionExists(context: PermissionContext): boolean {
  return (
    context.object.kind === "server" &&
    context.metadata.restrictions.some(
      (item) =>
        context.active.has(item.roleId) &&
        item.privileges.includes(context.privilege),
    )
  );
}
function permissionNotes(
  context: PermissionContext,
  knownContext: boolean,
  supported: boolean,
  hasActive: boolean,
): string[] {
  const notes: string[] = [];
  if (!knownContext)
    notes.push(
      "Login defaults or membership metadata are incomplete. Positive direct grants can still be explained; missing grants are inconclusive.",
    );
  if (!context.metadata.grantsComplete)
    notes.push(
      "The server exposes only part of its grant catalog to this login. Missing grants are inconclusive.",
    );
  if (
    context.metadata.engine === "mariadb" &&
    !context.metadata.restrictionsComplete
  )
    notes.push(
      "This server may support deny rules that this adapter cannot inspect; allow/deny conclusions are unavailable.",
    );
  if (!supported)
    notes.push(
      "This privilege is outside the supported object-privilege calculation.",
    );
  if (globalExceptionExists(context))
    notes.push(
      "This global privilege has database exceptions. Select a database, table or column to evaluate those restrictions.",
    );
  if (
    !hasActive &&
    context.object.tableId &&
    !context.object.column &&
    columnGrantExists(context)
  )
    notes.push(
      "Column-level grants exist. They do not grant this privilege on the whole table; select the specific column for its explanation.",
    );
  notes.push(
    "Metadata-derived object privileges only, not a test of login or statement execution. View security, proxy authentication, account state and engine rules can still affect an operation.",
  );
  return notes;
}
function permissionStatus(
  metadata: MysqlAnalysis,
  reasons: PermissionReason[],
  knownContext: boolean,
  supported: boolean,
  hasActive: boolean,
): MysqlPermissionResult["status"] {
  if (
    !supported ||
    (metadata.engine === "mariadb" && !metadata.restrictionsComplete)
  )
    return "unknown";
  if (hasActive) return "allowed";
  const certain =
    knownContext &&
    metadata.grantsComplete &&
    metadata.membershipsComplete &&
    metadata.restrictionsComplete;
  return certain && !reasons.some((item) => item.state === "unknown")
    ? "not-granted"
    : "unknown";
}
export function analyzeMysqlPermission(
  access: DatabaseAccess,
  roleId: string,
  objectId: string,
  privilege: string,
  mode: MysqlRoleMode = "session",
  selected: string[] = [],
): MysqlPermissionResult {
  const metadata = access.mysqlAnalysis;
  const role = access.roles.find((item) => item.id === roleId);
  const object = access.objects.find((item) => item.id === objectId);
  if (!metadata || !role || !object)
    return unknownPermission(
      mode,
      "This snapshot does not contain the metadata needed for effective analysis. Refresh the catalog.",
    );
  if (mode === "session" && roleId !== access.effectiveRoleId)
    return unknownPermission(
      mode,
      "Another account’s live session roles are not observable. Choose login defaults or a hypothetical role selection.",
    );
  const direct = access.memberships
    .filter((edge) => edge.memberId === roleId)
    .map((edge) => edge.roleId);
  const available = [...new Set([...direct, ...metadata.mandatoryRoleIds])];
  const invalid =
    mode === "selected"
      ? selectedRoleError(metadata, selected, available)
      : undefined;
  if (invalid) return unknownPermission(mode, invalid);
  const roots = roleRoots(metadata, role, mode, direct, available, selected);
  const allPaths = rolePaths(access, [roleId]);
  const enabledPaths = rolePaths(access, roots);
  const active = new Set([roleId, ...enabledPaths.keys()]);
  // ENABLED_ROLES is authoritative for this connection, even with a partial membership catalog.
  if (mode === "session") for (const id of role.usableRoleIds) active.add(id);
  const context = {
    access,
    metadata,
    role,
    object,
    privilege,
    active,
    allPaths,
    enabledPaths,
  };
  const knownContext =
    mode !== "defaults" ||
    (metadata.defaultsComplete && metadata.membershipsComplete);
  const reasons = permissionReasons(context);
  const supportedPrivileges: readonly string[] =
    mysqlPrivilegesForObject(object);
  const supported = supportedPrivileges.includes(privilege);
  const hasActive = reasons.some((item) => item.state === "active");
  return {
    status: permissionStatus(
      metadata,
      reasons,
      knownContext,
      supported,
      hasActive,
    ),
    context: contextName(mode, role),
    reasons,
    notes: permissionNotes(context, knownContext, supported, hasActive),
    activeRoleIds: [...active],
  };
}
