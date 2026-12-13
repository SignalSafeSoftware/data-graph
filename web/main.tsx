import { QueryClient } from "@tanstack/react-query";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { z } from "zod";
import { connectionSchema } from "../shared/contracts/connection.js";
import { graphSchema } from "../shared/contracts/graph.js";
import { sessionSchema } from "../shared/contracts/http.js";
import type {
  Connection,
  Login as LoginInput,
} from "../shared/contracts/connection.js";
import type { DatabaseGraph } from "../shared/contracts/graph.js";
import { message, onConnectionLost, request } from "./api.js";
import { Login } from "./Login.js";
import { DatabaseDialog } from "./DatabaseDialog.js";
import { Explorer } from "./Explorer.js";
import "@xyflow/react/dist/style.css";
import "bootstrap-icons/font/bootstrap-icons.css";
import "@signalsafe/content-editor-react/styles.css";
import "@signalsafe/tree-spec-editor-theme-bootstrap/styles.css";
import { AppearanceProvider } from "./Appearance.js";
import "@signalsafe/data-table/theme.css";
import "./style.css";
function App() {
  const [queryClient] = useState(() => new QueryClient());
  useEffect(() => () => queryClient.clear(), [queryClient]);
  const [graph, setGraph] = useState<DatabaseGraph | null>(null);
  const [lastConnection, setLastConnection] = useState<Connection>();
  const [changingDatabase, setChangingDatabase] = useState(false);
  const [hasSelectedDatabase, setHasSelectedDatabase] = useState(false);
  const [busy, setBusy] = useState(false);
  const [booting, setBooting] = useState(true);
  const [error, setError] = useState("");
  const [defaultServer, setDefaultServer] = useState("localhost");
  useEffect(
    () =>
      onConnectionLost((failure) => {
        queryClient.clear();
        setGraph(null);
        setChangingDatabase(false);
        setHasSelectedDatabase(false);
        setBusy(false);
        setError(message(failure));
      }),
    [queryClient],
  );
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const session = await request(
          "session",
          sessionSchema,
          undefined,
          controller.signal,
        );
        setDefaultServer(session.defaultServer);
        if (session.connection) {
          setLastConnection(session.connection);
          setGraph(
            await request("schema", graphSchema, undefined, controller.signal),
          );
          setChangingDatabase(true);
        }
      } catch (e) {
        if (!controller.signal.aborted) setError(message(e));
      } finally {
        if (!controller.signal.aborted) setBooting(false);
      }
    })();
    return () => {
      controller.abort();
    };
  }, []);
  async function login(input: LoginInput) {
    setBusy(true);
    setError("");
    try {
      setLastConnection(await request("login", connectionSchema, input));
      const next = await request("schema", graphSchema);
      queryClient.clear();
      setLastConnection(next.connection);
      setGraph(next);
      setHasSelectedDatabase(false);
      setChangingDatabase(true);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function refresh() {
    setBusy(true);
    setError("");
    try {
      const next = await request("schema", graphSchema);
      setLastConnection(next.connection);
      setGraph(next);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    setBusy(true);
    setError("");
    try {
      await request("logout", z.null(), {});
      setGraph(null);
      queryClient.clear();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  if (booting)
    return (
      <main className="loading-screen">
        <output>Opening Database Graph…</output>
      </main>
    );
  if (graph && changingDatabase) {
    return (
      <DatabaseDialog
        key={"database-picker:" + JSON.stringify(graph.connection)}
        queryClient={queryClient}
        graph={graph}
        hasSelectedDatabase={hasSelectedDatabase}
        busy={busy}
        error={error}
        onClose={() => {
          if (hasSelectedDatabase) setChangingDatabase(false);
          else void logout();
          setError("");
        }}
        onLogin={login}
        onSelect={async (database) => {
          setBusy(true);
          setError("");
          try {
            const next = await request("database", graphSchema, { database });
            setLastConnection(next.connection);
            setGraph(next);
            setHasSelectedDatabase(true);
            setChangingDatabase(false);
          } finally {
            setBusy(false);
          }
        }}
      />
    );
  }
  return graph ? (
    <Explorer
      queryClient={queryClient}
      key={JSON.stringify(graph.connection)}
      graph={graph}
      busy={busy}
      error={error}
      onRefresh={() => {
        void refresh();
      }}
      onChangeDatabase={() => {
        setError("");
        setChangingDatabase(true);
      }}
      onLogout={() => {
        void logout();
      }}
    />
  ) : (
    <Login
      defaultServer={defaultServer}
      connection={lastConnection}
      busy={busy}
      error={error}
      onLogin={login}
    />
  );
}
const root = document.getElementById("root");
if (!root) throw new Error("Missing app root");
createRoot(root).render(
  <StrictMode>
    <AppearanceProvider>
      <App />
    </AppearanceProvider>
  </StrictMode>,
);
