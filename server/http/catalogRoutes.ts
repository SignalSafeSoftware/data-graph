import { withSession } from "./sessionRequest.js";
import { z } from "zod";
import { selectDatabaseSchema } from "../../shared/contracts/connection.js";
import { graphSchema } from "../../shared/contracts/graph.js";
import { databaseClient } from "../database/connections.js";
import { readDatabases } from "../database/databases.js";
import { metadataAdapters } from "../database/registry.js";
import type { RouteContext } from "./context.js";
export function registerCatalogRoutes({
  app,
  sessions,
  COOKIE,
  cookieOptions,
}: RouteContext) {
  app.get(
    "/api/schema",
    { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (req, reply) => {
      return withSession(
        sessions,
        req.cookies[COOKIE],
        reply,
        "A schema refresh is already running.",
        async (session) => {
          try {
            return await metadataAdapters[session.login.adapter].readGraph(
              session.client,
              session.connection,
            );
          } catch {
            const id = req.cookies[COOKIE];
            if (id) await sessions.remove(id);
            reply.clearCookie(COOKIE, { path: "/" });
            return reply.code(503).send({
              message: "The database connection ended. Sign in again.",
            });
          }
        },
      );
    },
  );

  app.get(
    "/api/databases",
    { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
    async (req, reply) => {
      return withSession(
        sessions,
        req.cookies[COOKIE],
        reply,
        "A database request is already running.",
        async (session) => {
          return await readDatabases(session);
        },
      );
    },
  );
  app.post(
    "/api/database",
    {
      schema: {
        body: z.toJSONSchema(selectDatabaseSchema, { target: "draft-7" }),
      },
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
    },
    async (req, reply) => {
      return withSession(
        sessions,
        req.cookies[COOKIE],
        reply,
        "A database request is already running.",
        async (session) => {
          const input = selectDatabaseSchema.parse(req.body);
          const login = { ...session.login, database: input.database };
          const client = databaseClient(login);
          try {
            await client.connect();
            const connection = await metadataAdapters[
              login.adapter
            ].readConnection(client, login);
            const graph = graphSchema.parse(
              await metadataAdapters[login.adapter].readGraph(
                client,
                connection,
              ),
            );
            const id = await sessions.replace(
              req.cookies[COOKIE],
              client,
              connection,
              login,
            );
            reply.setCookie(COOKIE, id, cookieOptions);
            return graph;
          } catch {
            await client.end().catch(() => undefined);
            return reply.code(422).send({
              message:
                "Unable to open that database. Your current database is unchanged.",
            });
          }
        },
      );
    },
  );
  app.post(
    "/api/compare",
    {
      schema: {
        body: z.toJSONSchema(selectDatabaseSchema, { target: "draft-7" }),
      },
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
    },
    async (req, reply) => {
      return withSession(
        sessions,
        req.cookies[COOKIE],
        reply,
        "A database request is already running.",
        async (session) => {
          const input = selectDatabaseSchema.parse(req.body);
          const login = { ...session.login, database: input.database };
          const client = databaseClient(login);
          try {
            await client.connect();
            const adapter = metadataAdapters[login.adapter];
            return graphSchema.parse(
              await adapter.readGraph(
                client,
                await adapter.readConnection(client, login),
              ),
            );
          } catch {
            return reply.code(422).send({
              message:
                "Unable to inspect that database. Your current connection is unchanged.",
            });
          } finally {
            await client.end().catch(() => undefined);
          }
        },
      );
    },
  );
}
