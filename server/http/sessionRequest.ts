import { errorSchema } from "../../shared/contracts/http.js";
import type { FastifyReply } from "fastify";
import type { Sessions, Session } from "../sessions.js";
export async function withSession<T>(
  sessions: Sessions,
  id: string | undefined,
  reply: FastifyReply,
  busyMessage: string,
  action: (session: Session) => Promise<T>,
) {
  const session = sessions.get(id);
  if (!session) {
    reply
      .code(401)
      .send(
        errorSchema.parse({ message: "Sign in to a database to continue." }),
      );
    return undefined;
  }
  if (session.busy) {
    reply.code(409).send(errorSchema.parse({ message: busyMessage }));
    return undefined;
  }
  session.busy = true;
  try {
    return await action(session);
  } finally {
    session.busy = false;
  }
}
