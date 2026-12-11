import { registerSqlRoute } from "./sqlRoute.js";
import { dataRequestSchema } from "../shared/data.js";
import { readData } from "./data.js";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import staticFiles from "@fastify/static";
import { databaseClient } from "./connections.js";
import { readDatabases } from "./databases.js";
import { selectDatabaseSchema, graphSchema } from "../shared/contracts.js";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import {
  emptySchema,
  loginSchema,
  sessionSchema,
} from "../shared/contracts.js";
import { metadataAdapters } from "./registry.js";
import { Sessions, SESSION_TTL_MS } from "./sessions.js";
const COOKIE = "database_graph_session";
export interface AppOptions {
  publicDirectory?: string;
  secureCookies?: boolean;
  defaultServer?: string;
}
export async function createApp(options: AppOptions = {}) {
  const app = Fastify({
    logger: false,
    bodyLimit: 8192,
    requestTimeout: 20000,
    ajv: { customOptions: { removeAdditional: false, coerceTypes: false } },
  });
  const sessions = new Sessions();
  const secure = options.secureCookies ?? false;
  const cookieOptions = {
    httpOnly: true,
    sameSite: "strict",
    secure,
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
  } as const;
  await app.register(cookie);
  await app.register(rateLimit, { global: false });
  app.addHook("onRequest", async (req, reply) => {
    reply
      .header("Cache-Control", "no-store")
      .header("X-Content-Type-Options", "nosniff")
      .header("Referrer-Policy", "no-referrer")
      .header("X-Frame-Options", "DENY");
    reply.header(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    if (req.method !== "GET" && req.method !== "HEAD") {
      const origin = req.headers.origin;
      if (
        req.headers["x-database-graph-request"] !== "1" ||
        (origin &&
          origin !== `${secure ? "https" : "http"}://${req.headers.host ?? ""}`)
      )
        return reply
          .code(403)
          .send({ message: "Request origin could not be verified." });
    }
  });
  app.setErrorHandler((error, req, reply) => {
    if (
      error instanceof z.ZodError ||
      (error instanceof Error && "validation" in error)
    )
      return reply.code(400).send({
        message:
          req.routeOptions.url === "/api/sql"
            ? "Enter a SQL query of up to 20,000 characters."
            : "Check the submitted connection fields.",
      });
    if (
      error instanceof Error &&
      "statusCode" in error &&
      error.statusCode === 429
    )
      return reply
        .code(429)
        .send({ message: "Too many requests. Try again shortly." });
    return reply
      .code(500)
      .send({ message: "The request could not be completed." });
  });
  registerSqlRoute(app, sessions, COOKIE);
  app.get("/api/health", async () => ({ status: "ok" }));
  app.get("/api/session", async (req) =>
    sessionSchema.parse({
      connection: sessions.get(req.cookies[COOKIE])?.connection ?? null,
      defaultServer: options.defaultServer ?? "localhost",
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
      let id: string | undefined;
      // A disconnected client invalidates only its own session. Never log credentials or driver errors.
      client.on("error", () => {
        if (id) void sessions.remove(id);
      });
      try {
        await client.connect();
        const connection = await metadataAdapters[login.adapter].readConnection(
          client,
          login,
        );
        await metadataAdapters[login.adapter].readGraph(client, connection); // Refuse an unusable connection before creating a session.
        id = sessions.add(client, connection, login);
        const previous = req.cookies[COOKIE];
        if (previous) await sessions.remove(previous);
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
  app.get(
    "/api/schema",
    { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const session = sessions.get(req.cookies[COOKIE]);
      if (!session)
        return reply
          .code(401)
          .send({ message: "Sign in to a database to continue." });
      if (session.busy)
        return reply
          .code(409)
          .send({ message: "A schema refresh is already running." });
      session.busy = true;
      try {
        return await metadataAdapters[session.login.adapter].readGraph(
          session.client,
          session.connection,
        );
      } catch {
        const id = req.cookies[COOKIE];
        if (id) await sessions.remove(id);
        reply.clearCookie(COOKIE, { path: "/" });
        return reply
          .code(503)
          .send({ message: "The database connection ended. Sign in again." });
      } finally {
        session.busy = false;
      }
    },
  );

  app.post(
    "/api/data",
    {
      bodyLimit: 65536,
      config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
    },
    async (req, reply) => {
      const input = dataRequestSchema.safeParse(req.body);
      if (!input.success)
        return reply.code(400).send({
          message: "Check the columns, filters, sorting and page size.",
        });
      const session = sessions.get(req.cookies[COOKIE]);
      if (!session)
        return reply
          .code(401)
          .send({ message: "Sign in to a database to continue." });
      if (session.busy)
        return reply.code(409).send({
          message: "Another database request is running. Try again shortly.",
        });
      session.busy = true;
      try {
        const graph = await metadataAdapters[session.login.adapter].readGraph(
          session.client,
          session.connection,
        );
        return await readData(session.client, graph, input.data);
      } catch {
        return reply.code(400).send({
          message:
            "Unable to read these rows. Check your permissions and filter values, then try again.",
        });
      } finally {
        session.busy = false;
      }
    },
  );

  app.get(
    "/api/databases",
    { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const session = sessions.get(req.cookies[COOKIE]);
      if (!session)
        return reply
          .code(401)
          .send({ message: "Sign in to a database to continue." });
      if (session.busy)
        return reply
          .code(409)
          .send({ message: "A database request is already running." });
      session.busy = true;
      try {
        return await readDatabases(session);
      } finally {
        session.busy = false;
      }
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
      const previous = req.cookies[COOKIE];
      const session = sessions.get(previous);
      if (!session)
        return reply
          .code(401)
          .send({ message: "Sign in to a database to continue." });
      if (session.busy)
        return reply
          .code(409)
          .send({ message: "A database request is already running." });
      const input = selectDatabaseSchema.parse(req.body);
      const login = { ...session.login, database: input.database };
      const client = databaseClient(login);
      session.busy = true;
      try {
        await client.connect();
        const connection = await metadataAdapters[login.adapter].readConnection(
          client,
          login,
        );
        const graph = graphSchema.parse(
          await metadataAdapters[login.adapter].readGraph(client, connection),
        );
        const id = sessions.add(client, connection, login);
        reply.setCookie(COOKIE, id, cookieOptions);
        if (previous) await sessions.remove(previous);
        return graph;
      } catch {
        await client.end().catch(() => undefined);
        return reply.code(422).send({
          message:
            "Unable to open that database. Your current database is unchanged.",
        });
      } finally {
        session.busy = false;
      }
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
      const session = sessions.get(req.cookies[COOKIE]);
      if (!session)
        return reply
          .code(401)
          .send({ message: "Sign in to a database to continue." });
      if (session.busy)
        return reply
          .code(409)
          .send({ message: "A database request is already running." });
      const input = selectDatabaseSchema.parse(req.body);
      const login = { ...session.login, database: input.database };
      const client = databaseClient(login);
      session.busy = true;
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
        session.busy = false;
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
  const directory = options.publicDirectory ?? resolve("dist/public");
  if (existsSync(directory))
    await app.register(staticFiles, { root: directory });
  const timer = setInterval(() => {
    void sessions.sweep();
  }, 60000);
  timer.unref();
  app.addHook("onClose", async () => {
    clearInterval(timer);
    await sessions.close();
  });
  return app;
}
