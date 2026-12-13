import { z } from "zod";
import {
  catalogObjectSchema,
  dependencySchema,
} from "../../../shared/contracts/catalog.js";
import { healthSchema } from "../../../shared/contracts/health.js";
import type { DatabaseClient } from "../client.js";
import type {
  CatalogObject,
  Dependency,
  Table,
  ForeignKey,
} from "../../../shared/contracts/catalog.js";
import type { DatabaseHealth } from "../../../shared/contracts/health.js";

const OBJECTS = `WITH user_schemas AS (SELECT oid,nspname FROM pg_namespace WHERE nspname=ANY($2::text[])), objects AS (
 SELECT 'sequence:'||c.oid id,'sequence'::text kind,n.nspname schema,c.relname name,c.relname identity,NULL::text AS "tableId",
 format('CREATE SEQUENCE %I.%I START WITH %s INCREMENT BY %s MINVALUE %s MAXVALUE %s CACHE %s%s;',n.nspname,c.relname,s.seqstart,s.seqincrement,s.seqmin,s.seqmax,s.seqcache,CASE WHEN s.seqcycle THEN ' CYCLE' ELSE ' NO CYCLE' END) definition,
 json_build_array(json_build_object('name','Start','value',s.seqstart::text),json_build_object('name','Increment','value',s.seqincrement::text),json_build_object('name','Minimum','value',s.seqmin::text),json_build_object('name','Maximum','value',s.seqmax::text),json_build_object('name','Cycle','value',s.seqcycle::text)) attributes,NULL::json policy
 FROM pg_class c JOIN user_schemas n ON n.oid=c.relnamespace JOIN pg_sequence s ON s.seqrelid=c.oid WHERE CASE WHEN c.relkind='S' THEN has_sequence_privilege(c.oid,'USAGE,SELECT,UPDATE') ELSE false END
 UNION ALL
 SELECT 'enum:'||t.oid,'enum',n.nspname,t.typname,t.typname,NULL,
 format('CREATE TYPE %I.%I AS ENUM (%s);',n.nspname,t.typname,(SELECT string_agg(quote_literal(e.enumlabel),', ' ORDER BY e.enumsortorder) FROM pg_enum e WHERE e.enumtypid=t.oid)),
 json_build_array(json_build_object('name','Values','value',(SELECT string_agg(e.enumlabel,', ' ORDER BY e.enumsortorder) FROM pg_enum e WHERE e.enumtypid=t.oid))),NULL
 FROM pg_type t JOIN user_schemas n ON n.oid=t.typnamespace WHERE t.typtype='e' AND has_type_privilege(t.oid,'USAGE')
 UNION ALL
 SELECT 'domain:'||t.oid,'domain',n.nspname,t.typname,t.typname,NULL,
 format('CREATE DOMAIN %I.%I AS %s%s%s%s;',n.nspname,t.typname,format_type(t.typbasetype,t.typtypmod),CASE WHEN t.typnotnull THEN ' NOT NULL' ELSE '' END,CASE WHEN t.typdefault IS NULL THEN '' ELSE ' DEFAULT '||t.typdefault END,COALESCE((SELECT string_agg(' CONSTRAINT '||quote_ident(con.conname)||' '||pg_get_constraintdef(con.oid,true),' ' ORDER BY con.conname) FROM pg_constraint con WHERE con.contypid=t.oid),'')),
 json_build_array(json_build_object('name','Base type','value',format_type(t.typbasetype,t.typtypmod)),json_build_object('name','Not null','value',t.typnotnull::text)),NULL
 FROM pg_type t JOIN user_schemas n ON n.oid=t.typnamespace WHERE t.typtype='d' AND has_type_privilege(t.oid,'USAGE')
 UNION ALL
 SELECT CASE WHEN p.prokind='p' THEN 'procedure:' ELSE 'function:' END||p.oid,CASE WHEN p.prokind='p' THEN 'procedure' ELSE 'function' END,n.nspname,p.proname,p.proname||'('||pg_get_function_identity_arguments(p.oid)||')',NULL,
 CASE WHEN pg_has_role(p.proowner,'USAGE') THEN pg_get_functiondef(p.oid) ELSE NULL END,
 json_build_array(json_build_object('name','Arguments','value',pg_get_function_arguments(p.oid)),json_build_object('name','Returns','value',pg_get_function_result(p.oid)),json_build_object('name','Language','value',l.lanname),json_build_object('name','Security definer','value',p.prosecdef::text)),NULL
 FROM pg_proc p JOIN user_schemas n ON n.oid=p.pronamespace JOIN pg_language l ON l.oid=p.prolang WHERE p.prokind IN ('f','p') AND has_function_privilege(p.oid,'EXECUTE')
 UNION ALL
 SELECT 'trigger:'||t.oid,'trigger',n.nspname,t.tgname,c.relname||'.'||t.tgname,c.oid::text,
 CASE WHEN pg_has_role(c.relowner,'USAGE') THEN pg_get_triggerdef(t.oid,true)||';' ELSE NULL END,
 json_build_array(json_build_object('name','Table','value',c.relname),json_build_object('name','Enabled mode','value',CASE t.tgenabled WHEN 'D' THEN 'Disabled' WHEN 'R' THEN 'Replica' WHEN 'A' THEN 'Always' ELSE 'Origin' END)),NULL
 FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE NOT t.tgisinternal AND c.oid=ANY($1::oid[])
 UNION ALL
 SELECT 'partition:'||c.oid,'partition',n.nspname,c.relname,c.relname,c.oid::text,pg_get_expr(c.relpartbound,c.oid),
 json_build_array(json_build_object('name','Bounds','value',pg_get_expr(c.relpartbound,c.oid)),json_build_object('name','Partition key','value',pg_get_partkeydef(c.oid))),NULL
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relispartition AND c.oid=ANY($1::oid[])
 UNION ALL
 SELECT 'policy:'||p.oid,'policy',n.nspname,p.polname,c.relname||'.'||p.polname,c.oid::text,
 CASE WHEN pg_has_role(c.relowner,'USAGE') THEN format('CREATE POLICY %I ON %I.%I AS %s FOR %s TO %s%s%s;',p.polname,n.nspname,c.relname,CASE WHEN p.polpermissive THEN 'PERMISSIVE' ELSE 'RESTRICTIVE' END,CASE p.polcmd WHEN 'r' THEN 'SELECT' WHEN 'a' THEN 'INSERT' WHEN 'w' THEN 'UPDATE' WHEN 'd' THEN 'DELETE' ELSE 'ALL' END,(SELECT string_agg(CASE WHEN r=0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(r)) END,', ') FROM unnest(p.polroles) r),CASE WHEN p.polqual IS NULL THEN '' ELSE ' USING ('||pg_get_expr(p.polqual,p.polrelid)||')' END,CASE WHEN p.polwithcheck IS NULL THEN '' ELSE ' WITH CHECK ('||pg_get_expr(p.polwithcheck,p.polrelid)||')' END) ELSE NULL END,
 json_build_array(json_build_object('name','Table','value',c.relname),json_build_object('name','Mode','value',CASE WHEN p.polpermissive THEN 'Permissive' ELSE 'Restrictive' END)),
 json_build_object('roleIds',ARRAY(SELECT CASE WHEN r=0 THEN 'PUBLIC' ELSE r::text END FROM unnest(p.polroles) r),'command',CASE p.polcmd WHEN 'r' THEN 'SELECT' WHEN 'a' THEN 'INSERT' WHEN 'w' THEN 'UPDATE' WHEN 'd' THEN 'DELETE' ELSE 'ALL' END,'permissive',p.polpermissive,'using',CASE WHEN pg_has_role(c.relowner,'USAGE') THEN pg_get_expr(p.polqual,p.polrelid) ELSE NULL END,'check',CASE WHEN pg_has_role(c.relowner,'USAGE') THEN pg_get_expr(p.polwithcheck,p.polrelid) ELSE NULL END)
 FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.oid=ANY($1::oid[])
) SELECT * FROM objects ORDER BY kind,schema,identity`;

const DEPENDENCIES = `WITH visible AS (SELECT (e->>'className')::regclass::oid classid,(e->>'oid')::oid oid,e->>'id' id FROM jsonb_array_elements($1::jsonb) e)
 SELECT DISTINCT s.id source,t.id target,'catalog' kind,'Depends on' name FROM pg_depend d JOIN visible s ON s.classid=d.classid AND s.oid=d.objid JOIN visible t ON t.classid=d.refclassid AND t.oid=d.refobjid WHERE s.id<>t.id AND d.deptype<>'i'
 UNION
 SELECT DISTINCT s.id,t.id,'view','View dependency' FROM pg_rewrite r JOIN visible s ON s.classid='pg_class'::regclass AND s.oid=r.ev_class JOIN pg_depend d ON d.classid='pg_rewrite'::regclass AND d.objid=r.oid JOIN visible t ON t.classid=d.refclassid AND t.oid=d.refobjid WHERE s.id<>t.id`;
function catalogClass(kind: CatalogObject["kind"]): string {
  if (kind === "function" || kind === "procedure") return "pg_proc";
  if (kind === "enum" || kind === "domain") return "pg_type";
  if (kind === "policy") return "pg_policy";
  if (kind === "trigger") return "pg_trigger";
  return "pg_class";
}
function attachmentKind(
  kind: CatalogObject["kind"],
): "policy" | "partition" | "trigger" {
  if (kind === "policy") return "policy";
  if (kind === "partition") return "partition";
  return "trigger";
}
export async function readPostgresExtras(
  client: DatabaseClient,
  tables: Table[],
  schemas: string[],
  foreignKeys: ForeignKey[],
): Promise<{
  objects: CatalogObject[];
  dependencies: Dependency[];
  health: DatabaseHealth;
}> {
  const ids = tables.map((table) => table.id);
  const objects = z
    .array(catalogObjectSchema)
    .parse((await client.query(OBJECTS, [ids, schemas])).rows);
  const visible = [
    ...tables.map((table) => ({
      className: "pg_class",
      oid: table.id,
      id: "relation:" + table.id,
    })),
    ...objects
      .filter((object) => object.kind !== "partition")
      .map((object) => ({
        className: catalogClass(object.kind),
        oid: object.id.split(":").at(-1),
        id: object.id,
      })),
  ];
  const raw = (await client.query(DEPENDENCIES, [JSON.stringify(visible)]))
    .rows;
  const dependencies = z.array(dependencySchema).parse([
    ...raw.map((row) => ({
      ...row,
      id: JSON.stringify([row["source"], row["target"], row["kind"]]),
    })),
    ...foreignKeys.map((key) => ({
      id: "foreign-key:" + key.id,
      source: "relation:" + key.source,
      target: "relation:" + key.target,
      kind: "foreign key",
      name: key.name,
    })),
    ...objects
      .filter((object) => object.tableId)
      .map((object) => ({
        id: "owner:" + object.id,
        source: object.id,
        target: "relation:" + object.tableId,
        kind: attachmentKind(object.kind),
        name: "Attached to",
      })),
  ]);
  const relations = (
    await client.query(
      `SELECT c.oid::text AS "tableId",pg_total_relation_size(c.oid)::float8 AS "sizeBytes",CASE WHEN c.reltuples<0 THEN NULL ELSE c.reltuples::float8 END AS "estimatedRows",CASE WHEN GREATEST(s.last_analyze,s.last_autoanalyze) IS NULL THEN NULL ELSE to_char(GREATEST(s.last_analyze,s.last_autoanalyze) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') END AS "lastAnalyze" FROM pg_class c LEFT JOIN pg_stat_user_tables s ON s.relid=c.oid WHERE c.oid=ANY($1::oid[]) AND c.relkind IN ('r','p','m')`,
      [ids],
    )
  ).rows;
  const indexes = (
    await client.query(
      `SELECT i.indrelid::text AS "tableId",i.indexrelid::text AS "indexId",s.idx_scan::float8 AS scans,pg_relation_size(i.indexrelid)::float8 AS "sizeBytes",i.indisvalid AS valid FROM pg_index i LEFT JOIN pg_stat_user_indexes s ON s.indexrelid=i.indexrelid WHERE i.indrelid=ANY($1::oid[])`,
      [ids],
    )
  ).rows;
  const reset =
    (
      await client.query(
        `SELECT to_char(stats_reset AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS value FROM pg_stat_database WHERE datname=current_database()`,
      )
    ).rows[0]?.["value"] ?? null;
  return {
    objects,
    dependencies,
    health: healthSchema.parse({ relations, indexes, statsResetAt: reset }),
  };
}
