import { registerSessionRoutes } from "./http/sessionRoutes.js";
import { registerCatalogRoutes } from "./http/catalogRoutes.js";
import { registerDataRoutes } from "./http/dataRoutes.js";
import { registerSqlRoute } from "./http/sqlRoute.js";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import staticFiles from "@fastify/static";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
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
  app.addHook("onRequest", (req, reply, done) => {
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
    done();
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
  app.get("/api/health", () => ({ status: "ok" }));
  const routeContext = { app, sessions, COOKIE, cookieOptions };
  registerSessionRoutes(routeContext, options.defaultServer ?? "localhost");
  registerCatalogRoutes(routeContext);
  registerDataRoutes(routeContext);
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
