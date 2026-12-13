import { z } from "zod";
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
