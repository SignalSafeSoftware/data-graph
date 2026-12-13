import { z } from "zod";
export const databaseRoleSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  canLogin: z.boolean().nullable(),
  isRole: z.boolean().optional(),
  accountLocked: z.boolean().nullable().optional(),
  inherit: z.boolean().nullable(),
  superuser: z.boolean().nullable(),
  createDatabase: z.boolean().nullable(),
  createRole: z.boolean().nullable(),
  replication: z.boolean().nullable(),
  bypassRowSecurity: z.boolean().nullable(),
  connectionLimit: z.number().int().nullable(),
  usableRoleIds: z.array(z.string()),
});
export const membershipSchema = z.strictObject({
  inheritOption: z.boolean().optional(),
  roleId: z.string(),
  memberId: z.string(),
  grantorId: z.string(),
  adminOption: z.boolean(),
});
export const accessObjectSchema = z.strictObject({
  id: z.string(),
  kind: z.enum([
    "server",
    "database",
    "schema",
    "table",
    "partitioned",
    "view",
    "materialized view",
    "foreign table",
    "column",
  ]),
  name: z.string(),
  schema: z.string().nullable(),
  tableId: z.string().nullable(),
  column: z.string().nullable(),
  ownerRoleId: z.string(),
  rowSecurityEnabled: z.boolean().nullable(),
  rowSecurityForced: z.boolean().nullable(),
});
export const permissionGrantSchema = z.strictObject({
  id: z.string(),
  objectId: z.string(),
  granteeId: z.string().nullable(),
  grantorId: z.string(),
  privilege: z.string(),
  grantable: z.boolean(),
  source: z.enum(["explicit", "default ACL"]),
  scopePattern: z.string().optional(),
});
export const accessSchema = z.strictObject({
  mysqlAnalysis: z
    .strictObject({
      engine: z.enum(["mysql", "mariadb"]),
      grantsComplete: z.boolean(),
      membershipsComplete: z.boolean(),
      defaultsComplete: z.boolean(),
      defaults: z.array(
        z.strictObject({ memberId: z.string(), roleId: z.string() }),
      ),
      activateAllOnLogin: z.boolean(),
      mandatoryRoleIds: z.array(z.string()),
      restrictionsComplete: z.boolean(),
      restrictions: z.array(
        z.strictObject({
          roleId: z.string(),
          database: z.string(),
          privileges: z.array(z.string()),
        }),
      ),
    })
    .optional(),
  notes: z.array(z.string()).optional(),
  effectivePrivilegesAuthoritative: z.boolean().optional(),
  roles: z.array(databaseRoleSchema),
  memberships: z.array(membershipSchema),
  objects: z.array(accessObjectSchema),
  grants: z.array(permissionGrantSchema),
  effectiveRoleId: z.string(),
  effectivePrivileges: z.array(
    z.strictObject({ objectId: z.string(), privileges: z.array(z.string()) }),
  ),
});
export type DatabaseRole = z.infer<typeof databaseRoleSchema>;
export type AccessObject = z.infer<typeof accessObjectSchema>;
export type PermissionGrant = z.infer<typeof permissionGrantSchema>;
export type DatabaseAccess = z.infer<typeof accessSchema>;
