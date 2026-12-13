import { randomBytes } from "node:crypto";
import type { DatabaseClient } from "./database/client.js";
import type { Connection, Login } from "../shared/contracts/connection.js";
export const SESSION_TTL_MS = 30 * 60 * 1000;
const MAX_SESSIONS = 32;
export interface Session {
  client: DatabaseClient;
  login: Login;
  connection: Connection;
  expiresAt: number;
  busy: boolean;
}
export class Sessions {
  private readonly entries = new Map<string, Session>();
  constructor(private readonly now: () => number = Date.now) {}
  add(client: DatabaseClient, connection: Connection, login: Login): string {
    if (this.entries.size >= MAX_SESSIONS)
      throw new Error("Session capacity reached");
    const id = randomBytes(32).toString("base64url");
    this.store(id, {
      client,
      login,
      connection,
      expiresAt: this.now() + SESSION_TTL_MS,
      busy: false,
    });
    return id;
  }
  /** The caller validates the replacement connection before transferring ownership. */
  async replace(
    previousId: string | undefined,
    client: DatabaseClient,
    connection: Connection,
    login: Login,
  ): Promise<string> {
    if (!previousId) return this.add(client, connection, login);
    const previous = this.entries.get(previousId);
    if (!previous) return this.add(client, connection, login);
    const id = randomBytes(32).toString("base64url");
    const session: Session = {
      client,
      login,
      connection,
      expiresAt: this.now() + SESSION_TTL_MS,
      busy: false,
    };
    this.entries.delete(previousId);
    this.store(id, session);
    await previous.client.end().catch(() => undefined);
    return id;
  }
  private store(id: string, session: Session): void {
    this.entries.set(id, session);
    session.client.on("error", () => {
      void this.remove(id);
    });
  }
  get(id: string | undefined): Session | undefined {
    if (!id) return undefined;
    const session = this.entries.get(id);
    if (session && session.expiresAt <= this.now()) {
      void this.remove(id);
      return undefined;
    }
    if (session) session.expiresAt = this.now() + SESSION_TTL_MS;
    return session;
  }
  async remove(id: string): Promise<void> {
    const session = this.entries.get(id);
    this.entries.delete(id);
    await session?.client.end().catch(() => undefined);
  }
  async sweep(): Promise<void> {
    await Promise.all(
      [...this.entries]
        .filter(([, s]) => s.expiresAt <= this.now())
        .map(([id]) => this.remove(id)),
    );
  }
  async close(): Promise<void> {
    await Promise.all([...this.entries.keys()].map((id) => this.remove(id)));
  }
}
