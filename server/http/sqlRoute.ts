import { withSession } from "./sessionRequest.js";
import type { FastifyInstance } from "fastify";
import type { Sessions } from "../sessions.js";
import type { SqlResult } from "../../shared/sql.js";
import { sqlRequestSchema, sqlResultSchema } from "../../shared/sql.js";
import { errorSchema } from "../../shared/contracts/http.js";
import { databaseClient } from "../database/connections.js";
import { executeSql } from "../database/sql/execute.js";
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
      const outcome = await withSession(
        sessions,
        req.cookies[cookie],
        reply,
        "Another database request is running. Try again shortly.",
        async (session) => {
          const client = databaseClient(session.login);
          client.on("error", () => undefined);
          let outcome: { result: SqlResult } | { failure: string };
          try {
            await client.connect();
            outcome = {
              result: await executeSql(client, session.connection, input.sql),
            };
          } catch (error) {
            const failure =
              error instanceof Error
                ? error.message.slice(0, 1000) ||
                  "Unable to execute this read-only query."
                : "Unable to execute this read-only query.";
            outcome = { failure };
          } finally {
            await client.end().catch(() => undefined);
          }
          return outcome;
        },
      );
      if (!outcome) return reply;
      if ("failure" in outcome)
        return reply
          .code(400)
          .send(errorSchema.parse({ message: outcome.failure }));
      return outcome.result;
    },
  );
}
