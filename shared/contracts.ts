import { z } from "zod";
export const adapterSchema = z.enum(["postgresql", "mysql"]);
export const databaseAdapters = [
  { id: "postgresql", label: "PostgreSQL", defaultPort: 5432 },
  { id: "mysql", label: "MySQL / MariaDB", defaultPort: 3306 },
] as const;
// eslint-disable-next-line no-control-regex -- Reject PostgreSQL startup-message NUL separators (CVE-2026-142201).
const connectionIdentifierSchema = z.string().regex(/^[^\u0000]*$/u);
export const loginSchema = z.strictObject({
  adapter: adapterSchema,
  host: z
    .string()
    .trim()
    .min(1)
    .max(253)
    .regex(/^[a-zA-Z0-9._:-]+$/),
  port: z.number().int().min(1).max(65535),
  database: connectionIdentifierSchema.max(128).optional(),
  username: connectionIdentifierSchema.min(1).max(128),
  password: z.string().max(4096),
  tls: z.enum(["disable", "verify-full"]),
});
export type Login = z.infer<typeof loginSchema>;
export const connectionSchema = z.strictObject({
  adapter: adapterSchema,
  host: z.string(),
  port: z.number().int(),
  database: z.string(),
  username: z.string(),
  tls: z.enum(["disable", "verify-full"]),
  serverVersion: z.string(),
});
export type Connection = z.infer<typeof connectionSchema>;
export const columnSchema = z.strictObject({
  name: z.string(),
  type: z.string(),
  nullable: z.boolean(),
  primaryKey: z.boolean(),
  defaultValue: z.string().nullable(),
  comment: z.string().nullable(),
  identity: z.string(),
  generated: z.string(),
});
// Normalized catalog concepts; adapters advertise only what they can inspect.
export const catalogObjectKinds = [
  "sequence",
  "enum",
  "domain",
  "function",
  "procedure",
  "trigger",
  "partition",
  "policy",
] as const;
export const catalogObjectKindSchema = z.enum(catalogObjectKinds);
export const databaseCapabilitiesSchema = z.strictObject({
  objects: z.array(catalogObjectKindSchema),
  dependencies: z.boolean(),
  health: z.boolean(),
  users: z.boolean(),
  roles: z.boolean(),
  memberships: z.boolean(),
  permissions: z.boolean(),
  views: z.boolean(),
  materializedViews: z.boolean(),
  viewDefinitions: z.boolean(),
  indexes: z.boolean(),
  constraints: z.array(
    z.enum(["primary key", "foreign key", "unique", "check", "exclusion"]),
  ),
});
export const providerSchema = z.strictObject({
  engine: z.string().min(1),
  label: z.string().min(1),
  readOnly: z.literal(true),
  capabilities: databaseCapabilitiesSchema,
});
export type DatabaseProvider = z.infer<typeof providerSchema>;
export const constraintSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  kind: z.enum(["primary key", "foreign key", "unique", "check", "exclusion"]),
  columns: z.array(z.string()),
  definition: z.string(),
  deferrable: z.boolean(),
  initiallyDeferred: z.boolean(),
  validated: z.boolean(),
  referencedTableId: z.string().nullable(),
});
export const indexSchema = z.strictObject({
  id: z.string(),
  method: z.string(),
  columns: z.array(z.string()),
  predicate: z.string().nullable(),
  name: z.string(),
  definition: z.string(),
  unique: z.boolean(),
  primary: z.boolean(),
});
export const tableSchema = z.strictObject({
  id: z.string(),
  schema: z.string(),
  name: z.string(),
  kind: z.enum([
    "table",
    "partitioned",
    "view",
    "materialized view",
    "foreign table",
  ]),
  comment: z.string().nullable(),
  columns: z.array(columnSchema),
  indexes: z.array(indexSchema),
  constraints: z.array(constraintSchema),
  definition: z.string().nullable(),
});
export type Table = z.infer<typeof tableSchema>;
export const foreignKeySchema = z
  .strictObject({
    id: z.string(),
    name: z.string(),
    source: z.string(),
    target: z.string(),
    sourceColumns: z.array(z.string()).min(1),
    targetColumns: z.array(z.string()).min(1),
    onDelete: z.string(),
    onUpdate: z.string(),
    definition: z.string(),
  })
  .refine((f) => f.sourceColumns.length === f.targetColumns.length, {
    message: "Foreign key column counts differ",
  });
export type ForeignKey = z.infer<typeof foreignKeySchema>;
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
export const catalogObjectSchema = z.strictObject({
  id: z.string(),
  kind: catalogObjectKindSchema,
  schema: z.string(),
  name: z.string(),
  identity: z.string(),
  tableId: z.string().nullable(),
  definition: z.string().nullable(),
  attributes: z.array(
    z.strictObject({ name: z.string(), value: z.string().nullable() }),
  ),
  policy: z
    .strictObject({
      roleIds: z.array(z.string()),
      command: z.string(),
      permissive: z.boolean(),
      using: z.string().nullable(),
      check: z.string().nullable(),
    })
    .nullable(),
});
export type CatalogObject = z.infer<typeof catalogObjectSchema>;
export const dependencySchema = z.strictObject({
  id: z.string(),
  source: z.string(),
  target: z.string(),
  kind: z.enum([
    "foreign key",
    "catalog",
    "view",
    "partition",
    "trigger",
    "policy",
  ]),
  name: z.string(),
});
export type Dependency = z.infer<typeof dependencySchema>;
export const healthSchema = z.strictObject({
  statsResetAt: z.iso.datetime().nullable(),
  relations: z.array(
    z.strictObject({
      tableId: z.string(),
      sizeBytes: z.number().nonnegative().nullable(),
      estimatedRows: z.number().nonnegative().nullable(),
      lastAnalyze: z.iso.datetime().nullable(),
    }),
  ),
  indexes: z.array(
    z.strictObject({
      tableId: z.string(),
      indexId: z.string(),
      scans: z.number().nonnegative().nullable(),
      sizeBytes: z.number().nonnegative().nullable(),
      valid: z.boolean().nullable(),
    }),
  ),
});
export type DatabaseHealth = z.infer<typeof healthSchema>;
export const graphSchema = z.strictObject({
  objects: z.array(catalogObjectSchema),
  dependencies: z.array(dependencySchema),
  health: healthSchema,
  access: accessSchema,
  provider: providerSchema,
  connection: connectionSchema,
  capturedAt: z.iso.datetime(),
  tables: z.array(tableSchema),
  foreignKeys: z.array(foreignKeySchema),
});
export type DatabaseGraph = z.infer<typeof graphSchema>;
export const sessionSchema = z.strictObject({
  connection: connectionSchema.nullable(),
  defaultServer: z.string(),
});
export const errorSchema = z.strictObject({ message: z.string() });
export const emptySchema = z.strictObject({});

export const databaseChoiceSchema = z.strictObject({
  name: z.string(),
  owner: z.string(),
  current: z.boolean(),
  tables: z.number().int().nonnegative().nullable(),
  relations: z.number().int().nonnegative().nullable(),
  schemas: z.number().int().nonnegative().nullable(),
  available: z.boolean(),
});
export type DatabaseChoice = z.infer<typeof databaseChoiceSchema>;
export const databasesSchema = z.array(databaseChoiceSchema);
export const selectDatabaseSchema = z.strictObject({
  database: connectionIdentifierSchema.min(1).max(128),
});
