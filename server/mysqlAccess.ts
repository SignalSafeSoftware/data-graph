import { mysqlSchemaMatches } from "../shared/mysqlPermissionAnalysis.js";
import { z } from "zod";
import { accessSchema } from "../shared/contracts.js";
import type {
  DatabaseAccess,
  DatabaseRole,
  Table,
  AccessObject,
  PermissionGrant,
} from "../shared/contracts.js";
import type { DatabaseClient } from "./client.js";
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
  const current: [string, string] = [
    currentRaw.slice(0, split),
    currentRaw.slice(split + 1),
  ];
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
  const accounts = await optionalRows(
    client,
    maria
      ? "SELECT User AS user,Host AS host,JSON_VALUE(Priv,'$.is_role') AS isRole,JSON_VALUE(Priv,'$.account_locked') AS locked,JSON_VALUE(Priv,'$.default_role') AS defaultRole FROM mysql.global_priv ORDER BY User,Host"
      : "SELECT User AS user,Host AS host,account_locked AS locked FROM mysql.user ORDER BY User,Host",
  );
  if (accounts)
    for (const row of accounts) {
      const role = ensure(
        text(row, "user"),
        text(row, "host"),
        maria && yes(row["isRole"]),
      );
      role.accountLocked = yes(row["locked"]);
      role.canLogin = !role.isRole && !role.accountLocked;
    }
  else
    notes.push(
      "Server-wide account details are unavailable. Users and roles shown here are those disclosed by the current account’s metadata.",
    );
  const effectiveRole = ensure(...current);
  effectiveRole.canLogin = true;
  const memberships: DatabaseAccess["memberships"] = [];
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
  if (!fullEdges)
    notes.push(
      "Memberships are limited to applicable roles disclosed for this session.",
    );
  for (const edge of edges) {
    const member =
      "memberAccount" in edge
        ? parseGrantee(text(edge, "memberAccount"))
        : [text(edge, "memberUser"), text(edge, "memberHost")];
    const user = member[0],
      host = member[1];
    if (user === undefined || host === undefined) continue;
    const memberRole = ensure(user, host);
    const role = ensure(text(edge, "roleUser"), text(edge, "roleHost"), true);
    memberships.push({
      memberId: memberRole.id,
      roleId: role.id,
      grantorId: "unreported",
      adminOption: yes(edge["adminOption"]),
    });
  }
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
        (row) => ensure(text(row, "user"), text(row, "host"), true).id,
      ),
    ]),
  ];
  if (!maria)
    notes.push(
      "MySQL roles are accounts. Roles are identified by role membership metadata; an unassigned locked account is shown as a user rather than guessed to be a role. Session analysis uses enabled roles. Other contexts use login defaults or explicitly selected hypothetical roles.",
    );
  const defaults: { memberId: string; roleId: string }[] = [];
  let defaultsComplete = false;
  if (maria && accounts) {
    defaultsComplete = true;
    for (const row of accounts)
      if (typeof row["defaultRole"] === "string" && row["defaultRole"])
        defaults.push({
          memberId: accountId(text(row, "user"), text(row, "host")),
          roleId: ensure(row["defaultRole"], "", true).id,
        });
  }
  if (!maria) {
    const rows = await optionalRows(
      client,
      "SELECT USER AS user,HOST AS host,DEFAULT_ROLE_USER AS roleUser,DEFAULT_ROLE_HOST AS roleHost FROM mysql.default_roles",
    );
    defaultsComplete = rows !== undefined;
    for (const row of rows ?? [])
      defaults.push({
        memberId: ensure(text(row, "user"), text(row, "host")).id,
        roleId: ensure(text(row, "roleUser"), text(row, "roleHost"), true).id,
      });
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
    .map((row) => ensure(text(row, "user"), text(row, "host"), true).id);
  if (!defaultsComplete)
    for (const row of applicable)
      if (yes(row["isDefault"]))
        defaults.push({
          memberId: effectiveRole.id,
          roleId: ensure(text(row, "user"), text(row, "host"), true).id,
        });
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
  const restrictions: {
    roleId: string;
    database: string;
    privileges: string[];
  }[] = [];
  let restrictionsComplete = maria
    ? Number(version.split(".")[0]) < 13
    : !partialRevokes;
  if (!maria && partialRevokes) {
    const rows = await optionalRows(
      client,
      "SELECT User AS user,Host AS host,JSON_EXTRACT(User_attributes,'$.Restrictions') AS restrictions FROM mysql.user",
    );
    restrictionsComplete = rows !== undefined;
    const schema = z.array(
      z.strictObject({ Database: z.string(), Privileges: z.array(z.string()) }),
    );
    for (const row of rows ?? [])
      for (const item of schema.parse(
        typeof row["restrictions"] === "string"
          ? JSON.parse(row["restrictions"])
          : (row["restrictions"] ?? []),
      ))
        restrictions.push({
          roleId: ensure(text(row, "user"), text(row, "host")).id,
          database: item.Database,
          privileges: item.Privileges,
        });
  }
  const catalogChecks = [];
  for (const name of ["db", "tables_priv", "columns_priv"])
    catalogChecks.push(
      await optionalRows(client, `SELECT User,Host FROM mysql.${name}`),
    );
  const grantsComplete =
    accounts !== undefined && catalogChecks.every((rows) => rows !== undefined);
  const mysqlAnalysis = {
    engine: maria ? "mariadb" : "mysql",
    grantsComplete,
    membershipsComplete: fullEdges !== undefined,
    defaultsComplete,
    defaults,
    activateAllOnLogin,
    mandatoryRoleIds,
    restrictionsComplete,
    restrictions,
  };
  const objects = new Map<string, AccessObject>();
  function object(
    id: string,
    kind: AccessObject["kind"],
    name: string,
    schema: string | null,
    tableId: string | null = null,
    column: string | null = null,
  ) {
    const value: AccessObject = {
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
    objects.set(id, value);
    return value;
  }
  const server = object("server", "server", "Server-wide privileges", null);
  const schema = object("schema:" + database, "schema", database, database);
  for (const table of tables)
    object(
      "relation:" + table.id,
      table.kind,
      table.name,
      table.schema,
      table.id,
    );
  const grants: PermissionGrant[] = [];
  for (const row of (await client.query(PRIVILEGES, [database, database]))
    .rows) {
    const grantee = text(row, "grantee");
    const [user, host] = parseGrantee(grantee);
    const role =
      maria && user.toUpperCase() === "PUBLIC" && host === ""
        ? null
        : ensure(user, host, maria && host === "");
    let target: AccessObject | undefined;
    const scope = text(row, "scope");
    if (scope === "server") target = server;
    else if (scope === "schema") {
      if (
        !mysqlSchemaMatches(text(row, "schemaName"), database, partialRevokes)
      )
        continue;
      target = schema;
    } else {
      const table = tables.find(
        (table) =>
          table.name === row["tableName"] && table.schema === row["schemaName"],
      );
      if (!table) continue;
      if (scope === "column") {
        const name = text(row, "columnName");
        if (!table.columns.some((column) => column.name === name)) continue;
        const id = JSON.stringify(["column", table.id, name]);
        target =
          objects.get(id) ??
          object(
            id,
            "column",
            table.name + "." + name,
            table.schema,
            table.id,
            name,
          );
      } else target = objects.get("relation:" + table.id);
    }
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
      ...(scope === "schema" ? { scopePattern: text(row, "schemaName") } : {}),
    });
  }
  return accessSchema.parse({
    mysqlAnalysis,
    roles: [...roles.values()].sort((a, b) => a.name.localeCompare(b.name)),
    memberships,
    objects: [...objects.values()],
    grants,
    effectiveRoleId: effectiveRole.id,
    effectivePrivileges: [],
    effectivePrivilegesAuthoritative: false,
    notes,
  });
}
