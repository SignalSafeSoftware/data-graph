import type { FastifyInstance } from "fastify";
import type { Sessions } from "./sessions.js";
import type { SqlResult } from "../shared/sql.js";
import { sqlRequestSchema, sqlResultSchema } from "../shared/sql.js";
import { errorSchema } from "../shared/contracts.js";
import { databaseClient } from "./connections.js";
import { executeSql } from "./sql.js";
import { z } from "zod";
export function registerSqlRoute(
  app: FastifyInstance,
  sessions: Sessions,
  cookie: string,
) {
  const error = z.toJSONSchema(errorSchema, { target: "draft-7" });
  app.post(
    "/api/sql",
    {
      bodyLimit: 100000,
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
      schema: {
        body: z.toJSONSchema(sqlRequestSchema, { target: "draft-7" }),
        response: {
          200: z.toJSONSchema(sqlResultSchema, { target: "draft-7" }),
          400: error,
          401: error,
          403: error,
          409: error,
          429: error,
          500: error,
        },
      },
    },
    async (req, reply) => {
      const input = sqlRequestSchema.parse(req.body);
      const session = sessions.get(req.cookies[cookie]);
      if (!session)
        return reply.code(401).send(
          errorSchema.parse({
            message: "Sign in to a database to continue.",
          }),
        );
      if (session.busy)
        return reply.code(409).send(
          errorSchema.parse({
            message: "Another database request is running. Try again shortly.",
          }),
        );
      session.busy = true;
      const client = databaseClient(session.login);
      client.on("error", () => undefined);
      let result: SqlResult | undefined;
      let failure = "";
      try {
        await client.connect();
        result = await executeSql(client, session.connection, input.sql);
      } catch (error) {
        failure =
          error instanceof Error
            ? error.message.slice(0, 1000) ||
              "Unable to execute this read-only query."
            : "Unable to execute this read-only query.";
      } finally {
        await client.end().catch(() => undefined);
        session.busy = false;
      }
      return failure
        ? reply.code(400).send(errorSchema.parse({ message: failure }))
        : (result ??
            reply
              .code(500)
              .send(
                errorSchema.parse({ message: "No query result was returned." }),
              ));
    },
  );
}
