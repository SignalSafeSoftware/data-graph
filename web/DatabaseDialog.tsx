import { useEffect, useState } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { DatabaseSelectionTable } from "./DatabaseSelectionTable.js";
import { databasesSchema } from "../shared/contracts/connection.js";
import type {
  DatabaseChoice,
  Login as LoginInput,
} from "../shared/contracts/connection.js";
import type { DatabaseGraph } from "../shared/contracts/graph.js";
import { request, message } from "./api.js";
import { Property } from "./Property.js";
import { Login } from "./Login.js";
interface Props {
  queryClient: QueryClient;
  graph: DatabaseGraph;
  hasSelectedDatabase: boolean;
  busy: boolean;
  error: string;
  onClose: () => void;
  onSelect: (database: string) => Promise<void>;
  onLogin: (input: LoginInput) => Promise<void>;
}
export function DatabaseDialog({
  queryClient,
  graph,
  hasSelectedDatabase,
  busy,
  error,
  onClose,
  onSelect,
  onLogin,
}: Readonly<Props>) {
  const [databases, setDatabases] = useState<DatabaseChoice[]>([]);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState("");
  const [newConnection, setNewConnection] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void request("databases", databasesSchema, undefined, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setDatabases(value);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setFailure(message(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [revision]);
  async function select(database: string) {
    setPending(true);
    setFailure("");
    try {
      await onSelect(database);
    } catch (error) {
      setFailure(message(error));
    } finally {
      setPending(false);
    }
  }
  return (
    <main
      className="database-picker-page"
      aria-labelledby="database-picker-title"
    >
      <header className="database-picker-header">
        <h1 id="database-picker-title" className="h4 mb-0">
          <i className="bi bi-database me-2" aria-hidden="true" />
          <span>Databases</span>
        </h1>
      </header>
      <div className="database-picker-body">
        {(failure || error) && (
          <div className="alert alert-danger" role="alert">
            {failure || error}
          </div>
        )}
        <div className="database-picker-columns">
          <aside aria-label="Connection properties">
            {newConnection ? (
              <Login
                defaultServer={graph.connection.host}
                connection={graph.connection}
                busy={busy}
                error=""
                onCancel={() => setNewConnection(false)}
                onLogin={onLogin}
              />
            ) : (
              <>
                <h3 className="h6">Connection properties</h3>
                <Property label="Server" value={graph.connection.host} />
                <Property label="Port" value={String(graph.connection.port)} />
                <Property label="Username" value={graph.connection.username} />
                <Property
                  label="Connection security"
                  value={
                    graph.connection.tls === "verify-full"
                      ? "TLS · verify server certificate"
                      : "Local network · TLS off"
                  }
                />
                <Property
                  label="Database version"
                  value={graph.connection.serverVersion}
                />
                <button
                  type="button"
                  className="btn btn-outline-secondary btn-sm mt-3"
                  disabled={pending || busy}
                  onClick={() => setNewConnection(true)}
                >
                  New connection
                </button>
              </>
            )}
          </aside>
          <DatabaseSelectionTable
            connection={graph.connection}
            queryClient={queryClient}
            databases={databases}
            showCurrentDatabase={hasSelectedDatabase}
            active={!pending && !busy && !loading}
            loading={loading}
            onSelect={select}
            onRefresh={() => {
              setLoading(true);
              setFailure("");
              setRevision((value) => value + 1);
            }}
            onClose={onClose}
          />
        </div>
      </div>
    </main>
  );
}
