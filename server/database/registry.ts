import { postgresAdapter } from "./postgresql/catalog.js";
import { mysqlAdapter } from "./mysql/catalog.js";
export const metadataAdapters = {
  postgresql: postgresAdapter,
  mysql: mysqlAdapter,
};
