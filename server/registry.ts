import { postgresAdapter } from "./catalog.js";
import { mysqlAdapter } from "./mysqlCatalog.js";
export const metadataAdapters = {
  postgresql: postgresAdapter,
  mysql: mysqlAdapter,
};
