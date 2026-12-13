import { withSession } from "./sessionRequest.js";
import { dataRequestSchema } from "../../shared/data.js";
import { readData } from "../database/data.js";
import { metadataAdapters } from "../database/registry.js";
import type { RouteContext } from "./context.js";
export function registerDataRoutes({ app, sessions, COOKIE }: RouteContext) {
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
      return withSession(
        sessions,
        req.cookies[COOKIE],
        reply,
        "Another database request is running. Try again shortly.",
        async (session) => {
          try {
            const graph = await metadataAdapters[
              session.login.adapter
            ].readGraph(session.client, session.connection);
            return await readData(session.client, graph, input.data);
          } catch {
            return reply.code(400).send({
              message:
                "Unable to read these rows. Check your permissions and filter values, then try again.",
            });
          }
        },
      );
    },
  );
}
