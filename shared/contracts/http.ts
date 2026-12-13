import { z } from "zod";
import { connectionSchema } from "./connection.js";
export const sessionSchema = z.strictObject({
  connection: connectionSchema.nullable(),
  defaultServer: z.string(),
});
export const errorSchema = z.strictObject({ message: z.string() });
export const emptySchema = z.strictObject({});
