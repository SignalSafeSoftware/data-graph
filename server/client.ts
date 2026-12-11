/** Driver-neutral connection. Catalog schemas validate all returned metadata. */
export interface DatabaseClient {
  connect(): Promise<unknown>;
  end(): Promise<void>;
  on(event: "error", listener: (error: Error) => void): unknown;
  query(
    sql: string,
    values?: unknown[],
  ): Promise<{ rows: Record<string, unknown>[]; fields?: { name: string }[] }>;
}
