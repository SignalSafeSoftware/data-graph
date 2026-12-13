import { adapterSchema, databaseAdapters } from "../shared/contracts.js";
import { useState } from "react";
import type { FormEvent } from "react";
import type { Connection, Login as LoginInput } from "../shared/contracts.js";
interface Props {
  defaultServer: string;
  connection?: Connection | undefined;
  onCancel?: (() => void) | undefined;
  busy: boolean;
  error: string;
  onLogin: (input: LoginInput) => Promise<void>;
}
export function Login({
  defaultServer,
  connection,
  onCancel,
  busy,
  error,
  onLogin,
}: Readonly<Props>) {
  const selectedConnection = connection;
  const [adapter, setAdapter] = useState(
    selectedConnection?.adapter ?? databaseAdapters[0].id,
  );
  const [port, setPort] = useState(
    selectedConnection?.port ?? databaseAdapters[0].defaultPort,
  );
  const [password, setPassword] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const host = form.get("host");
    const database = form.get("database");
    const username = form.get("username");
    const input: LoginInput = {
      adapter: adapterSchema.parse(form.get("adapter")),
      host: typeof host === "string" ? host : "",
      port: Number(form.get("port")),
      database: typeof database === "string" ? database : "",
      username: typeof username === "string" ? username : "",
      password,
      tls: form.get("tls") === "verify-full" ? "verify-full" : "disable",
    };
    setPassword("");
    await onLogin(input);
  }
  return (
    <main className="login-page">
      <section className="login-story">
        <div className="brand">
          <span className="brand-icon">▦</span> SignalSafe <b>Database Graph</b>
        </div>
        <div className="story-main">
          <span className="eyebrow">YOUR SCHEMA, CONNECTED</span>
          <h1>
            Find your way
            <br />
            through the database.
          </h1>
          <p>
            Tables, columns, and relationships.
            <br />
            One connected view of your database schema.
          </p>
          <div className="schema-illustration" aria-hidden="true">
            <div className="mini-table">
              <b>▦ customers</b>
              <span>
                <i>PK</i> id <em>bigint</em>
              </span>
              <span>
                name <em>text</em>
              </span>
              <span>
                email <em>text</em>
              </span>
            </div>
            <div className="relation-line" />
            <div className="mini-table second">
              <b>▦ orders</b>
              <span>
                <i>PK</i> id <em>bigint</em>
              </span>
              <span>
                <i>FK</i> customer_id <em>bigint</em>
              </span>
              <span>
                created_at <em>timestamp</em>
              </span>
            </div>
          </div>
        </div>
        <p className="story-foot">
          READ-ONLY BY DESIGN <span>●</span> LIVE SCHEMA METADATA
        </p>
      </section>
      <section className="login-side">
        <form
          className="login-form"
          onSubmit={(event) => {
            void submit(event);
          }}
        >
          <span className="connection-icon" aria-hidden="true">
            ↗
          </span>
          <h2>{onCancel ? "Change database" : "Connect to database"}</h2>
          <p>Use your database credentials to explore its structure.</p>
          <fieldset key={JSON.stringify(selectedConnection)} disabled={busy}>
            <label>
              <span>Adapter</span>
              <select
                name="adapter"
                value={adapter}
                onChange={(event) => {
                  const value = adapterSchema.parse(event.currentTarget.value);
                  for (const item of databaseAdapters) {
                    if (item.id === value) {
                      setAdapter(item.id);
                      setPort(item.defaultPort);
                    }
                  }
                }}
              >
                {databaseAdapters.map((adapter) => (
                  <option key={adapter.id} value={adapter.id}>
                    {adapter.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="form-row">
              <label className="host-field">
                <span>Server</span>
                <input
                  name="host"
                  defaultValue={selectedConnection?.host ?? defaultServer}
                  required
                  autoComplete="off"
                  placeholder="database"
                  maxLength={253}
                />
              </label>
              <label>
                <span>Port</span>
                <input
                  name="port"
                  type="number"
                  min={1}
                  max={65535}
                  value={port}
                  onChange={(event) => setPort(Number(event.target.value))}
                  required
                />
              </label>
            </div>
            <label>
              <span>Database</span>
              <input
                name="database"
                defaultValue={selectedConnection?.database}
                autoComplete="off"
                placeholder="Optional"
                maxLength={128}
              />
            </label>
            <label>
              <span>Username</span>
              <input
                name="username"
                defaultValue={selectedConnection?.username}
                required
                autoComplete="username"
                placeholder="postgres"
                maxLength={128}
              />
            </label>
            <label>
              <span>Password</span>
              <input
                name="password"
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                }}
                autoComplete="current-password"
                maxLength={4096}
              />
            </label>
            <label>
              <span>Connection security</span>
              <select
                name="tls"
                defaultValue={selectedConnection?.tls ?? "disable"}
              >
                <option value="disable">Local network · TLS off</option>
                <option value="verify-full">
                  TLS · verify server certificate
                </option>
              </select>
            </label>
            {error && (
              <div className="error-box" role="alert">
                {error}
              </div>
            )}
            <button className="primary connect-button" type="submit">
              {busy ? "Connecting…" : "Connect & explore"}{" "}
              <span aria-hidden="true">→</span>
            </button>
            {onCancel && (
              <button
                type="button"
                className="btn btn-outline-secondary"
                onClick={onCancel}
              >
                Cancel
              </button>
            )}
          </fieldset>
          <p className="login-note">
            Credentials stay on the server for this session. Schema metadata
            loads first. Table rows load only when you open the Data view.
          </p>
        </form>
      </section>
    </main>
  );
}
