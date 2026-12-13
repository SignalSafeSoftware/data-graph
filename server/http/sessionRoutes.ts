import { z } from "zod";
import { emptySchema, sessionSchema } from "../../shared/contracts/http.js";
import { loginSchema } from "../../shared/contracts/connection.js";
import { databaseClient } from "../database/connections.js";
import { metadataAdapters } from "../database/registry.js";
import type { RouteContext } from "./context.js";
export function registerSessionRoutes(
  { app, sessions, COOKIE, cookieOptions }: RouteContext,
  defaultServer: string,
) {
  app.get("/api/session", (req) =>
    sessionSchema.parse({
      connection: sessions.get(req.cookies[COOKIE])?.connection ?? null,
      defaultServer: defaultServer,
    }),
  );
  app.post(
    "/api/login",
    {
      schema: { body: z.toJSONSchema(loginSchema, { target: "draft-7" }) },
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
    },
    async (req, reply) => {
      const login = loginSchema.parse(req.body);
      const client = databaseClient(login);
      try {
        await client.connect();
        const connection = await metadataAdapters[login.adapter].readConnection(
          client,
          login,
        );
        await metadataAdapters[login.adapter].readGraph(client, connection); // Refuse an unusable connection before creating a session.
        const id = await sessions.replace(
          req.cookies[COOKIE],
          client,
          connection,
          login,
        );
        reply.setCookie(COOKIE, id, cookieOptions);
        return connection;
      } catch (error) {
        await client.end().catch(() => undefined);
        return reply.code(401).send({
          message:
            error instanceof Error &&
            "code" in error &&
            error.code === "PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED"
              ? "This MySQL account requires a secure connection. Select TLS and configure a trusted server certificate."
              : "Unable to connect. Check the server, database, credentials and TLS setting.",
        });
      }
    },
  );
  app.post(
    "/api/logout",
    { schema: { body: z.toJSONSchema(emptySchema, { target: "draft-7" }) } },
    async (req, reply) => {
      emptySchema.parse(req.body);
      const id = req.cookies[COOKIE];
      if (id) await sessions.remove(id);
      reply.clearCookie(COOKIE, { path: "/" });
      return reply.code(204).send();
    },
  );
}
