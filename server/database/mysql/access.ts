import { mysqlSchemaMatches } from "../../../shared/mysqlSchemaPattern.js";
import { z } from "zod";
import { accessSchema } from "../../../shared/contracts/access.js";
import type {
  DatabaseAccess,
  DatabaseRole,
  AccessObject,
  PermissionGrant,
} from "../../../shared/contracts/access.js";
import type { Table } from "../../../shared/contracts/catalog.js";
import type { DatabaseClient } from "../client.js";
const text = (row: Record<string, unknown>, key: string) =>
  z.string().parse(row[key]);
const yes = (value: unknown) =>
  value === true ||
  value === 1 ||
  value === "1" ||
  value === "Y" ||
  value === "YES" ||
  value === "true";
const accountId = (user: string, host: string) => JSON.stringify([user, host]);
const displayAccount = (user: string, host: string) =>
  "'" + user.replaceAll("'", "''") + "'@'" + host.replaceAll("'", "''") + "'";
/** INFORMATION_SCHEMA grantees use SQL-quoted user@host; MariaDB roles can be bare names. */
export function parseGrantee(value: string): [string, string] {
  const match = /^'((?:[^'\\]|\\.|'')*)'@'((?:[^'\\]|\\.|'')*)'$/.exec(value);
  if (match?.[1] !== undefined && match[2] !== undefined)
    return [
      match[1].replace(/\\(.)/g, "$1").replaceAll("''", "'"),
      match[2].replace(/\\(.)/g, "$1").replaceAll("''", "'"),
    ];
  const at = value.lastIndexOf("@");
  return at < 0
    ? [value.replace(/^'(.*)'$/, "$1"), ""]
    : [value.slice(0, at), value.slice(at + 1)];
}
async function optionalRows(client: DatabaseClient, sql: string) {
  try {
    return (await client.query(sql)).rows;
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      [
        "ER_TABLEACCESS_DENIED_ERROR",
        "ER_COLUMNACCESS_DENIED_ERROR",
        "ER_SPECIFIC_ACCESS_DENIED_ERROR",
        "ER_DBACCESS_DENIED_ERROR",
      ].includes(String(error.code))
    )
      return undefined;
    throw error;
  }
}
const PRIVILEGES = `SELECT GRANTEE grantee,PRIVILEGE_TYPE privilege,IS_GRANTABLE grantable,'server' scope,NULL AS schemaName,NULL AS tableName,NULL AS columnName FROM information_schema.USER_PRIVILEGES
 UNION ALL SELECT GRANTEE,PRIVILEGE_TYPE,IS_GRANTABLE,'schema',TABLE_SCHEMA,NULL,NULL FROM information_schema.SCHEMA_PRIVILEGES
 UNION ALL SELECT GRANTEE,PRIVILEGE_TYPE,IS_GRANTABLE,'table',TABLE_SCHEMA,TABLE_NAME,NULL FROM information_schema.TABLE_PRIVILEGES WHERE TABLE_SCHEMA=?
 UNION ALL SELECT GRANTEE,PRIVILEGE_TYPE,IS_GRANTABLE,'column',TABLE_SCHEMA,TABLE_NAME,COLUMN_NAME FROM information_schema.COLUMN_PRIVILEGES WHERE TABLE_SCHEMA=?`;
type AccessRow = Record<string, unknown>;
type MysqlAnalysis = NonNullable<DatabaseAccess["mysqlAnalysis"]>;
function roleRegistry(maria: boolean) {
  const roles = new Map<string, DatabaseRole>();
  function ensure(user: string, host: string, isRole = false) {
    const id = accountId(user, host);
    let role = roles.get(id);
    if (!role) {
      role = {
        id,
        name: maria && isRole ? user : displayAccount(user, host),
        canLogin: null,
        isRole,
        accountLocked: null,
        inherit: null,
        superuser: null,
        createDatabase: null,
        createRole: null,
        replication: null,
        bypassRowSecurity: null,
        connectionLimit: null,
        usableRoleIds: [id],
      };
      roles.set(id, role);
    }
    if (isRole) {
      role.isRole = true;
      if (maria) {
        role.name = user;
        role.canLogin = false;
      }
    }
    return role;
  }
  return { roles, ensure };
}
type RoleRegistry = ReturnType<typeof roleRegistry>;
async function readAccounts(
  client: DatabaseClient,
  maria: boolean,
  registry: RoleRegistry,
) {
  const accounts = await optionalRows(
    client,
    maria
      ? "SELECT User AS user,Host AS host,JSON_VALUE(Priv,'$.is_role') AS isRole,JSON_VALUE(Priv,'$.account_locked') AS locked,JSON_VALUE(Priv,'$.default_role') AS defaultRole FROM mysql.global_priv ORDER BY User,Host"
      : "SELECT User AS user,Host AS host,account_locked AS locked FROM mysql.user ORDER BY User,Host",
  );
  for (const row of accounts ?? []) {
    const role = registry.ensure(
      text(row, "user"),
      text(row, "host"),
      maria && yes(row["isRole"]),
    );
    role.accountLocked = yes(row["locked"]);
    role.canLogin = !role.isRole && !role.accountLocked;
  }
  return accounts;
}
async function readMemberships(
  client: DatabaseClient,
  maria: boolean,
  registry: RoleRegistry,
) {
  const fullEdges = await optionalRows(
    client,
    maria
      ? "SELECT User AS memberUser,Host AS memberHost,Role AS roleUser,'' AS roleHost,Admin_option AS adminOption FROM mysql.roles_mapping ORDER BY User,Host,Role"
      : "SELECT TO_USER AS memberUser,TO_HOST AS memberHost,FROM_USER AS roleUser,FROM_HOST AS roleHost,WITH_ADMIN_OPTION AS adminOption FROM mysql.role_edges ORDER BY TO_USER,TO_HOST,FROM_USER,FROM_HOST",
  );
  const edges =
    fullEdges ??
    (
      await client.query(
        maria
          ? "SELECT GRANTEE AS memberAccount,ROLE_NAME AS roleUser,'' AS roleHost,IS_GRANTABLE AS adminOption,IS_DEFAULT AS isDefault FROM information_schema.APPLICABLE_ROLES"
          : "SELECT GRANTEE AS memberUser,GRANTEE_HOST AS memberHost,ROLE_NAME AS roleUser,ROLE_HOST AS roleHost,IS_GRANTABLE AS adminOption,IS_DEFAULT AS isDefault FROM information_schema.APPLICABLE_ROLES",
      )
    ).rows;
  const memberships: DatabaseAccess["memberships"] = [];
  for (const edge of edges) {
    const member: [string, string] =
      "memberAccount" in edge
        ? parseGrantee(text(edge, "memberAccount"))
        : [text(edge, "memberUser"), text(edge, "memberHost")];
    const [user, host] = member;
    const memberRole = registry.ensure(user, host);
    const role = registry.ensure(
      text(edge, "roleUser"),
      text(edge, "roleHost"),
      true,
    );
    memberships.push({
      memberId: memberRole.id,
      roleId: role.id,
      grantorId: "unreported",
      adminOption: yes(edge["adminOption"]),
    });
  }
  return { memberships, complete: fullEdges !== undefined };
}
async function readSessionRoles(
  client: DatabaseClient,
  maria: boolean,
  registry: RoleRegistry,
  effectiveRole: DatabaseRole,
) {
  const enabled = (
    await client.query(
      maria
        ? "SELECT ROLE_NAME AS user,'' AS host FROM information_schema.ENABLED_ROLES WHERE ROLE_NAME IS NOT NULL"
        : "SELECT ROLE_NAME AS user,ROLE_HOST AS host FROM information_schema.ENABLED_ROLES",
    )
  ).rows;
  effectiveRole.usableRoleIds = [
    ...new Set([
      effectiveRole.id,
      ...enabled.map(
        (row) => registry.ensure(text(row, "user"), text(row, "host"), true).id,
      ),
    ]),
  ];
}
function accountDefaults(
  accounts: AccessRow[],
  registry: RoleRegistry,
): MysqlAnalysis["defaults"] {
  return accounts.flatMap((row) => {
    const defaultRole = row["defaultRole"];
    if (typeof defaultRole !== "string" || !defaultRole) return [];
    return [
      {
        memberId: accountId(text(row, "user"), text(row, "host")),
        roleId: registry.ensure(defaultRole, "", true).id,
      },
    ];
  });
}
async function readDefaults(
  client: DatabaseClient,
  maria: boolean,
  registry: RoleRegistry,
  accounts: AccessRow[] | undefined,
  effectiveRole: DatabaseRole,
) {
  let defaults: MysqlAnalysis["defaults"] = [];
  let defaultsComplete = false;
  if (maria && accounts) {
    defaultsComplete = true;
    defaults = accountDefaults(accounts, registry);
  }
  if (!maria) {
    const rows = await optionalRows(
      client,
      "SELECT USER AS user,HOST AS host,DEFAULT_ROLE_USER AS roleUser,DEFAULT_ROLE_HOST AS roleHost FROM mysql.default_roles",
    );
    defaultsComplete = rows !== undefined;
    defaults = (rows ?? []).map((row) => ({
      memberId: registry.ensure(text(row, "user"), text(row, "host")).id,
      roleId: registry.ensure(
        text(row, "roleUser"),
        text(row, "roleHost"),
        true,
      ).id,
    }));
  }
  const applicable = (
    await client.query(
      maria
        ? "SELECT ROLE_NAME AS user,'' AS host,IS_DEFAULT AS isDefault FROM information_schema.APPLICABLE_ROLES"
        : "SELECT ROLE_NAME AS user,ROLE_HOST AS host,IS_DEFAULT AS isDefault,IS_MANDATORY AS mandatory FROM information_schema.APPLICABLE_ROLES",
    )
  ).rows;
  const mandatoryRoleIds = applicable
    .filter((row) => yes(row["mandatory"]))
    .map(
      (row) => registry.ensure(text(row, "user"), text(row, "host"), true).id,
    );
  if (!defaultsComplete)
    defaults.push(
      ...applicable
        .filter((row) => yes(row["isDefault"]))
        .map((row) => ({
          memberId: effectiveRole.id,
          roleId: registry.ensure(text(row, "user"), text(row, "host"), true)
            .id,
        })),
    );
  return { defaults, defaultsComplete, mandatoryRoleIds };
}
async function readRestrictions(
  client: DatabaseClient,
  maria: boolean,
  version: string,
  registry: RoleRegistry,
) {
  let activateAllOnLogin = false,
    partialRevokes = false;
  if (!maria) {
    const row =
      (
        await client.query(
          "SELECT @@global.activate_all_roles_on_login AS activateAll,@@global.partial_revokes AS partialRevokes",
        )
      ).rows[0] ?? {};
    activateAllOnLogin = yes(row["activateAll"]);
    partialRevokes = yes(row["partialRevokes"]);
  }
  let restrictionsComplete = maria
    ? Number(version.split(".")[0]) < 13
    : !partialRevokes;
  const restrictions: MysqlAnalysis["restrictions"] = [];
  if (!maria && partialRevokes) {
    const rows = await optionalRows(
      client,
      "SELECT User AS user,Host AS host,JSON_EXTRACT(User_attributes,'$.Restrictions') AS restrictions FROM mysql.user",
    );
    restrictionsComplete = rows !== undefined;
    const schema = z.array(
      z.strictObject({ Database: z.string(), Privileges: z.array(z.string()) }),
    );
    for (const row of rows ?? []) {
      const raw = row["restrictions"];
      const items = schema.parse(
        typeof raw === "string" ? JSON.parse(raw) : (raw ?? []),
      );
      restrictions.push(
        ...items.map((item) => ({
          roleId: registry.ensure(text(row, "user"), text(row, "host")).id,
          database: item.Database,
          privileges: item.Privileges,
        })),
      );
    }
  }
  return {
    activateAllOnLogin,
    partialRevokes,
    restrictionsComplete,
    restrictions,
  };
}
function registerObject(
  objects: Map<string, AccessObject>,
  id: string,
  kind: AccessObject["kind"],
  name: string,
  schema: string | null,
  tableId: string | null = null,
  column: string | null = null,
): AccessObject {
  const object: AccessObject = {
    id,
    kind,
    name,
    schema,
    tableId,
    column,
    ownerRoleId: "",
    rowSecurityEnabled: null,
    rowSecurityForced: null,
  };
  objects.set(id, object);
  return object;
}
function accessObjects(tables: Table[], database: string) {
  const objects = new Map<string, AccessObject>();
  registerObject(objects, "server", "server", "Server-wide privileges", null);
  registerObject(objects, "schema:" + database, "schema", database, database);
  for (const table of tables)
    registerObject(
      objects,
      "relation:" + table.id,
      table.kind,
      table.name,
      table.schema,
      table.id,
    );
  return objects;
}
function grantTarget(
  row: AccessRow,
  tables: Table[],
  database: string,
  partialRevokes: boolean,
  objects: Map<string, AccessObject>,
) {
  const scope = text(row, "scope");
  if (scope === "server") return objects.get("server");
  if (scope === "schema") {
    if (!mysqlSchemaMatches(text(row, "schemaName"), database, partialRevokes))
      return undefined;
    return objects.get("schema:" + database);
  }
  const table = tables.find(
    (table) =>
      table.name === row["tableName"] && table.schema === row["schemaName"],
  );
  if (!table) return undefined;
  if (scope !== "column") return objects.get("relation:" + table.id);
  const name = text(row, "columnName");
  if (!table.columns.some((column) => column.name === name)) return undefined;
  const id = JSON.stringify(["column", table.id, name]);
  return (
    objects.get(id) ??
    registerObject(
      objects,
      id,
      "column",
      table.name + "." + name,
      table.schema,
      table.id,
      name,
    )
  );
}
interface GrantContext {
  tables: Table[];
  database: string;
  maria: boolean;
  partialRevokes: boolean;
  registry: RoleRegistry;
  objects: Map<string, AccessObject>;
}
async function readGrants(
  client: DatabaseClient,
  context: GrantContext,
): Promise<PermissionGrant[]> {
  const grants: PermissionGrant[] = [];
  for (const row of (
    await client.query(PRIVILEGES, [context.database, context.database])
  ).rows) {
    const [user, host] = parseGrantee(text(row, "grantee"));
    const role =
      context.maria && user.toUpperCase() === "PUBLIC" && host === ""
        ? null
        : context.registry.ensure(user, host, context.maria && host === "");
    const target = grantTarget(
      row,
      context.tables,
      context.database,
      context.partialRevokes,
      context.objects,
    );
    if (!target) continue;
    const privilege = text(row, "privilege");
    grants.push({
      id: JSON.stringify([target.id, role?.id ?? null, privilege]),
      objectId: target.id,
      granteeId: role?.id ?? null,
      grantorId: "unreported",
      privilege,
      grantable: yes(row["grantable"]),
      source: "explicit",
      ...(text(row, "scope") === "schema"
        ? { scopePattern: text(row, "schemaName") }
        : {}),
    });
  }
  return grants;
}
export async function readMysqlAccess(
  client: DatabaseClient,
  tables: Table[],
  database: string,
  maria: boolean,
  version: string,
): Promise<DatabaseAccess> {
  const notes = [
    "Grant metadata is limited by the connected account’s inspection privileges. Global grants apply beyond this database; table and column grants are limited to visible relations. Grantor identities are not reported by these catalogs.",
  ];
  const currentRaw = text(
    (await client.query("SELECT CURRENT_USER() AS account")).rows[0] ?? {},
    "account",
  );
  const split = currentRaw.lastIndexOf("@");
  const registry = roleRegistry(maria);
  const accounts = await readAccounts(client, maria, registry);
  if (!accounts)
    notes.push(
      "Server-wide account details are unavailable. Users and roles shown here are those disclosed by the current account’s metadata.",
    );
  const effectiveRole = registry.ensure(
    currentRaw.slice(0, split),
    currentRaw.slice(split + 1),
  );
  effectiveRole.canLogin = true;
  const memberships = await readMemberships(client, maria, registry);
  if (!memberships.complete)
    notes.push(
      "Memberships are limited to applicable roles disclosed for this session.",
    );
  await readSessionRoles(client, maria, registry, effectiveRole);
  if (!maria)
    notes.push(
      "MySQL roles are accounts. Roles are identified by role membership metadata; an unassigned locked account is shown as a user rather than guessed to be a role. Session analysis uses enabled roles. Other contexts use login defaults or explicitly selected hypothetical roles.",
    );
  const defaults = await readDefaults(
    client,
    maria,
    registry,
    accounts,
    effectiveRole,
  );
  const restrictions = await readRestrictions(client, maria, version, registry);
  // These probes share one metadata connection and intentionally execute in order.
  const catalogChecks = [
    await optionalRows(client, "SELECT User,Host FROM mysql.db"),
    await optionalRows(client, "SELECT User,Host FROM mysql.tables_priv"),
    await optionalRows(client, "SELECT User,Host FROM mysql.columns_priv"),
  ];
  const objects = accessObjects(tables, database);
  const grants = await readGrants(client, {
    tables,
    database,
    maria,
    partialRevokes: restrictions.partialRevokes,
    registry,
    objects,
  });
  return accessSchema.parse({
    mysqlAnalysis: {
      engine: maria ? "mariadb" : "mysql",
      grantsComplete:
        accounts !== undefined &&
        catalogChecks.every((rows) => rows !== undefined),
      membershipsComplete: memberships.complete,
      ...defaults,
      activateAllOnLogin: restrictions.activateAllOnLogin,
      restrictionsComplete: restrictions.restrictionsComplete,
      restrictions: restrictions.restrictions,
    },
    roles: [...registry.roles.values()].sort((a, b) =>
      a.name.localeCompare(b.name),
    ),
    memberships: memberships.memberships,
    objects: [...objects.values()],
    grants,
    effectiveRoleId: effectiveRole.id,
    effectivePrivileges: [],
    effectivePrivilegesAuthoritative: false,
    notes,
  });
}
