import type { DatabaseClient } from "../client.js";
import { accessSchema } from "../../../shared/contracts/access.js";
import type { DatabaseAccess } from "../../../shared/contracts/access.js";

// Explicit pg_roles columns only: passwords and authentication secrets are never queried.
const ROLES = `SELECT r.oid::text id, r.rolname name, r.rolcanlogin AS "canLogin", r.rolinherit inherit,
 r.rolsuper superuser, r.rolcreatedb AS "createDatabase", r.rolcreaterole AS "createRole",
 r.rolreplication replication, r.rolbypassrls AS "bypassRowSecurity", r.rolconnlimit AS "connectionLimit",
 ARRAY(SELECT u.oid::text FROM pg_roles u WHERE pg_has_role(r.oid,u.oid,'USAGE') ORDER BY u.oid) AS "usableRoleIds"
 FROM pg_roles r ORDER BY r.rolname`;
const MEMBERSHIPS = `SELECT m.roleid::text AS "roleId", m.member::text AS "memberId", m.grantor::text AS "grantorId", m.admin_option AS "adminOption", COALESCE((to_jsonb(m)->>'inherit_option')::boolean,r.rolinherit) AS "inheritOption" FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member ORDER BY m.roleid,m.member,m.grantor`;

// Only the current database and namespaces/relations visible in the schema snapshot.
// Column objects are included only when they have explicit column grants.
const OBJECTS = `WITH objects AS (
 SELECT 'database:'||d.oid id,'database'::text kind,d.datname name,NULL::text schema,NULL::text AS "tableId",NULL::text AS "column",
 d.datdba::text AS "ownerRoleId",NULL::boolean AS "rowSecurityEnabled",NULL::boolean AS "rowSecurityForced",d.datacl acl,'d'::"char" aclkind,d.oid object_oid,NULL::int attnum
 FROM pg_database d WHERE d.datname=current_database()
 UNION ALL
 SELECT 'schema:'||n.oid,'schema',n.nspname,n.nspname,NULL,NULL,n.nspowner::text,NULL,NULL,n.nspacl,'n'::"char",n.oid,NULL
 FROM pg_namespace n WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname !~ '^pg_' AND
 (has_schema_privilege(n.oid,'USAGE') OR has_schema_privilege(n.oid,'CREATE'))
 UNION ALL
 SELECT 'relation:'||c.oid,CASE c.relkind WHEN 'v' THEN 'view' WHEN 'm' THEN 'materialized view' WHEN 'p' THEN 'partitioned' WHEN 'f' THEN 'foreign table' ELSE 'table' END,
 c.relname,n.nspname,c.oid::text,NULL,c.relowner::text,c.relrowsecurity,c.relforcerowsecurity,c.relacl,'r'::"char",c.oid,NULL
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.oid=ANY($1::oid[])
 UNION ALL
 SELECT 'column:'||c.oid||':'||a.attnum,'column',c.relname||'.'||a.attname,n.nspname,c.oid::text,a.attname,c.relowner::text,NULL,NULL,a.attacl,'c'::"char",c.oid,a.attnum::int
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid
 WHERE c.oid=ANY($1::oid[]) AND a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL
) SELECT id,kind,name,schema,"tableId","column","ownerRoleId","rowSecurityEnabled","rowSecurityForced",
 COALESCE((SELECT json_agg(json_build_object('id',o.id||':'||a.grantee||':'||a.grantor||':'||a.privilege_type,
 'objectId',o.id,'granteeId',NULLIF(a.grantee,0)::text,'grantorId',a.grantor::text,'privilege',a.privilege_type,
 'grantable',a.is_grantable,'source',CASE WHEN o.acl IS NULL THEN 'default ACL' ELSE 'explicit' END)
 ORDER BY a.grantee,a.privilege_type) FROM aclexplode(COALESCE(o.acl,acldefault(o.aclkind,o."ownerRoleId"::oid))) a),'[]'::json) AS grants,
 ARRAY(SELECT privilege FROM unnest(CASE o.kind WHEN 'database' THEN ARRAY['CONNECT','CREATE','TEMPORARY'] WHEN 'schema' THEN ARRAY['USAGE','CREATE'] WHEN 'column' THEN ARRAY['SELECT','INSERT','UPDATE','REFERENCES'] ELSE ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] END) privilege
 WHERE CASE o.kind WHEN 'database' THEN has_database_privilege(o.object_oid,privilege) WHEN 'schema' THEN has_schema_privilege(o.object_oid,privilege) WHEN 'column' THEN has_column_privilege(o.object_oid,o.attnum::smallint,privilege) ELSE has_table_privilege(o.object_oid,privilege) END) AS effective
 FROM objects o ORDER BY kind,schema,name`;

export async function readAccess(
  client: DatabaseClient,
  visibleRelationIds: string[],
): Promise<DatabaseAccess> {
  const roles = (await client.query(ROLES)).rows;
  const memberships = (await client.query(MEMBERSHIPS)).rows;
  const rows = (await client.query(OBJECTS, [visibleRelationIds])).rows;
  const current = await client.query(
    "SELECT oid::text id FROM pg_roles WHERE rolname=current_user",
  );
  return accessSchema.parse({
    roles,
    memberships,
    objects: rows.map((row) => ({
      id: row["id"],
      kind: row["kind"],
      name: row["name"],
      schema: row["schema"],
      tableId: row["tableId"],
      column: row["column"],
      ownerRoleId: row["ownerRoleId"],
      rowSecurityEnabled: row["rowSecurityEnabled"],
      rowSecurityForced: row["rowSecurityForced"],
    })),
    grants: rows.flatMap((row) =>
      Array.isArray(row["grants"]) ? row["grants"] : [],
    ),
    effectiveRoleId: current.rows[0]?.id,
    effectivePrivileges: rows.map((row) => ({
      objectId: row["id"],
      privileges: row["effective"],
    })),
  });
}
