import type { DatabaseClient } from "./client.js";
import type { Connection, Login } from "../../shared/contracts/connection.js";
import type { DatabaseGraph } from "../../shared/contracts/graph.js";
import type { DatabaseProvider } from "../../shared/contracts/catalog.js";

/** Adapters normalize engine catalogs; the UI consumes only shared concepts. */
export interface MetadataAdapter {
  provider: DatabaseProvider;
  readConnection(client: DatabaseClient, login: Login): Promise<Connection>;
  readGraph(
    client: DatabaseClient,
    connection: Connection,
  ): Promise<DatabaseGraph>;
}
