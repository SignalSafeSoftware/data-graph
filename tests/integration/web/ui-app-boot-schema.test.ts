import "../../support/dom.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { act, screen } from "@testing-library/react";
import { fixture } from "../../support/fixtures.js";

test("a restored session whose catalog is unavailable returns to login with its connection fields", async (t) => {
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    const path = String(input).replace("/api/", "");
    if (path === "session")
      return Response.json({
        defaultServer: "default-host",
        connection: fixture.connection,
      });
    if (path === "schema")
      return Response.json(
        { message: "Session catalog unavailable" },
        { status: 503 },
      );
    throw new Error("Unexpected endpoint: " + path);
  });
  document.body.innerHTML = '<div id="root"></div>';
  await act(async () => {
    await import("../../../web/main.js");
  });
  await screen.findByRole("heading", { name: "Connect to database" });
  assert.equal(
    screen.getByRole("alert").textContent,
    "Session catalog unavailable",
  );
  assert.equal(
    screen.getByLabelText<HTMLInputElement>("Server").value,
    fixture.connection.host,
  );
  assert.equal(
    screen.getByLabelText<HTMLInputElement>("Port").value,
    String(fixture.connection.port),
  );
  assert.equal(
    screen.getByLabelText<HTMLInputElement>("Database").value,
    fixture.connection.database,
  );
  assert.equal(
    screen.getByLabelText<HTMLInputElement>("Username").value,
    fixture.connection.username,
  );
  assert.equal(screen.getByLabelText<HTMLInputElement>("Password").value, "");
  assert.ok(
    screen.queryByRole("toolbar", { name: "Database actions" }) === null,
  );
});
