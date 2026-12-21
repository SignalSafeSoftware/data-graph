import { z } from "zod";
export const adapterSchema = z.enum(["postgresql", "mysql"]);
export const databaseAdapters = [
  { id: "postgresql", label: "PostgreSQL", defaultPort: 5432 },
  { id: "mysql", label: "MySQL / MariaDB", defaultPort: 3306 },
] as const;
// PostgreSQL uses NUL as a startup-message separator. Fastify needs the
// equivalent JSON Schema pattern because Zod refinements aren't exported.
const connectionIdentifierSchema = z
  .string()
  .refine((value) => !value.includes("\0"), "Identifiers cannot contain NUL")
  .meta({ pattern: String.raw`^[^\u0000]*$` });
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
