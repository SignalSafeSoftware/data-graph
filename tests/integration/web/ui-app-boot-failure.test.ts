import "../../support/dom.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { act, fireEvent, screen } from "@testing-library/react";
import { fixture } from "../../support/fixtures.js";

test("failed session discovery opens login and a failed initial schema load preserves the newly authenticated connection", async (t) => {
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    const path = String(input).replace("/api/", "");
    requests.push(path);
    if (path === "session")
      return Response.json(
        { message: "Session discovery failed" },
        { status: 400 },
      );
    if (path === "login") return Response.json(fixture.connection);
    if (path === "schema")
      return Response.json(
        { message: "Catalog not accessible" },
        { status: 400 },
      );
    throw new Error("Unexpected endpoint: " + path);
  });
  document.body.innerHTML = '<div id="root"></div>';
  await act(async () => {
    await import("../../../web/main.js");
  });
  assert.equal(
    (await screen.findByRole("alert")).textContent,
    "Session discovery failed",
  );
  assert.equal(
    screen.getByLabelText<HTMLInputElement>("Server").value,
    "localhost",
  );
  fireEvent.change(screen.getByLabelText("Server"), {
    target: { value: "localhost" },
  });
  fireEvent.change(screen.getByLabelText("Database"), {
    target: { value: fixture.connection.database },
  });
  fireEvent.change(screen.getByLabelText("Username"), {
    target: { value: fixture.connection.username },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "password" },
  });
  fireEvent.submit(
    screen.getByRole("button", { name: "Connect & explore" }).closest("form") ??
      assert.fail("Login form missing"),
  );
  assert.equal(
    (await screen.findByText("Catalog not accessible")).textContent,
    "Catalog not accessible",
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
  assert.equal(
    screen.getByRole<HTMLButtonElement>("button", { name: "Connect & explore" })
      .disabled,
    false,
  );
  assert.deepEqual(requests.slice(-2), ["login", "schema"]);
});
