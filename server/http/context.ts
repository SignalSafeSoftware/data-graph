import type { FastifyInstance } from "fastify";
import type { Sessions } from "../sessions.js";
export interface RouteContext {
  app: FastifyInstance;
  sessions: Sessions;
  COOKIE: string;
  cookieOptions: {
    httpOnly: true;
    sameSite: "strict";
    secure: boolean;
    path: string;
    maxAge: number;
  };
}
