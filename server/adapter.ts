import type { DatabaseClient } from "./client.js";
import type {
  Connection,
  DatabaseGraph,
  Login,
  DatabaseProvider,
} from "../shared/contracts.js";

/** Adapters normalize engine catalogs; the UI consumes only shared concepts. */
export interface MetadataAdapter {
  provider: DatabaseProvider;
  readConnection(client: DatabaseClient, login: Login): Promise<Connection>;
  readGraph(
    client: DatabaseClient,
    connection: Connection,
  ): Promise<DatabaseGraph>;
}
