import "../../support/dom.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { workspaceState } from "../../support/ui-fixtures.js";
import {
  connectionKey,
  emptyLibrary,
  writeLibrary,
} from "../../../web/workspaces.js";
import { fixture } from "../../support/fixtures.js";

async function click(element: Element) {
  await act(async () => {
    fireEvent.click(element);
  });
}

test("restored sessions select a database, recover failures, reconnect with retained fields and clear passwords", async (t) => {
  const failures = new Map<string, string>();
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    const path = String(input).replace("/api/", "");
    requests.push(path);
    const failure = failures.get(path);
    if (failure)
      return Response.json(
        { message: failure },
        { status: path === "sql" ? 503 : 400 },
      );
    switch (path) {
      case "session":
        return Response.json({
          defaultServer: "server.local",
          connection: fixture.connection,
        });
      case "schema":
      case "database":
        return Response.json(fixture);
      case "login":
        return Response.json(fixture.connection);
      case "logout":
        return new Response(null, { status: 204 });
      case "databases":
        return Response.json([
          {
            name: "graph_test",
            owner: "reader",
            tables: 3,
            relations: 3,
            schemas: 2,
            current: true,
            available: true,
          },
        ]);
      default:
        throw new Error("Unexpected endpoint: " + path);
    }
  });
  const identity = connectionKey(fixture.connection);
  writeLibrary(localStorage, {
    ...emptyLibrary(),
    workspaces: [
      {
        id: "auto:" + identity,
        name: "Last session",
        connectionKey: identity,
        state: workspaceState(),
      },
    ],
  });
  document.body.innerHTML = '<div id="root"></div>';
  await act(async () => {
    await import("../../../web/main.js");
  });
  const picker = await screen.findByRole("main", { name: "Databases" });
  await click(await within(picker).findByRole("link", { name: "graph_test" }));
  await screen.findByRole("toolbar", { name: "Database actions" });
  failures.set("schema", "Refresh failed");
  await click(
    screen.getAllByRole("button", { name: "Refresh" })[0] ?? document.body,
  );
  await screen.findByText("Refresh failed");
  failures.delete("schema");
  await click(
    screen.getAllByRole("button", { name: "Refresh" })[0] ?? document.body,
  );
  await waitFor(() => assert.ok(screen.queryByText("Refresh failed") === null));
  await click(screen.getByRole("button", { name: "Change database" }));
  await screen.findByRole("main", { name: "Databases" });
  await click(screen.getByRole("button", { name: "Close database picker" }));
  await screen.findByRole("toolbar", { name: "Database actions" });
  failures.set("logout", "Logout failed");
  await click(screen.getByRole("button", { name: "Disconnect" }));
  await screen.findByText("Logout failed");
  failures.delete("logout");
  await click(screen.getByRole("button", { name: "Disconnect" }));
  await screen.findByRole("heading", { name: "Connect to database" });
  assert.equal(
    screen.getByLabelText<HTMLInputElement>("Server").value,
    "localhost",
  );
  assert.equal(screen.getByLabelText<HTMLInputElement>("Port").value, "5432");
  assert.equal(
    screen.getByLabelText<HTMLInputElement>("Database").value,
    "graph_test",
  );
  assert.equal(
    screen.getByLabelText<HTMLInputElement>("Username").value,
    "reader",
  );
  assert.equal(screen.getByLabelText<HTMLInputElement>("Password").value, "");
  failures.set("login", "Wrong password");
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "wrong" },
  });
  fireEvent.submit(
    screen.getByRole("button", { name: "Connect & explore" }).closest("form") ??
      document.body,
  );
  await screen.findByText("Wrong password");
  assert.equal(screen.getByLabelText<HTMLInputElement>("Password").value, "");
  failures.delete("login");
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "right" },
  });
  fireEvent.submit(
    screen.getByRole("button", { name: "Connect & explore" }).closest("form") ??
      document.body,
  );
  await screen.findByRole("main", { name: "Databases" });
  await click(await screen.findByRole("link", { name: "graph_test" }));
  await screen.findByRole("toolbar", { name: "Database actions" });
  failures.set("sql", "Connection lost");
  await click(screen.getByRole("tab", { name: "SQL" }));
  fireEvent.change(screen.getByRole("textbox", { name: "SQL query" }), {
    target: { value: "SELECT 1" },
  });
  await click(screen.getByRole("button", { name: "Run query" }));
  await screen.findByRole("heading", { name: "Connect to database" });
  assert.equal(
    screen.getByLabelText<HTMLInputElement>("Database").value,
    "graph_test",
  );
  assert.equal(screen.getByLabelText<HTMLInputElement>("Password").value, "");
  assert.ok(screen.getByText("Connection lost"));
  assert.ok(
    requests.includes("login") &&
      requests.includes("database") &&
      requests.includes("sql"),
  );
});
