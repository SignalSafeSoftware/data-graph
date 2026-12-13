import "../../support/dom.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { fixture } from "../../support/fixtures.js";

test("startup keeps the loading screen until session discovery finishes and ignores the canceled StrictMode request", async (t) => {
  const requests: AbortSignal[] = [];
  let complete: (response: Response) => void = () =>
    assert.fail("Session request has not started");
  const pending = new Promise<Response>((resolve) => {
    complete = resolve;
  });
  t.mock.method(
    globalThis,
    "fetch",
    async (input: string | URL | Request, init?: RequestInit) => {
      if (input === "/api/login") return Response.json(fixture.connection);
      if (input === "/api/schema") return Response.json(fixture);
      if (input === "/api/databases") return Response.json([]);
      if (input === "/api/logout") return new Response(null, { status: 204 });
      assert.equal(input, "/api/session");
      const signal = init?.signal;
      assert.ok(signal);
      requests.push(signal);
      if (requests.length === 1) {
        return new Promise<Response>((_resolve, reject) => {
          signal.addEventListener(
            "abort",
            () =>
              reject(
                new DOMException("Canceled startup request", "AbortError"),
              ),
            { once: true },
          );
        });
      }
      return pending;
    },
  );
  document.body.innerHTML = '<div id="root"></div>';
  await act(async () => {
    await import("../../../web/main.js");
  });
  assert.equal(requests.length, 2);
  assert.equal(requests[0]?.aborted, true);
  assert.ok(screen.getByText("Opening Database Graph…"));
  assert.ok(
    screen.queryByRole("heading", { name: "Connect to database" }) === null,
  );
  await act(async () => {
    complete(
      Response.json({ defaultServer: "compose-database", connection: null }),
    );
  });
  await screen.findByRole("heading", { name: "Connect to database" });
  assert.equal(
    screen.getByLabelText<HTMLInputElement>("Server").value,
    "compose-database",
  );
  assert.equal(screen.getByLabelText<HTMLInputElement>("Port").value, "5432");
  assert.equal(screen.getByLabelText<HTMLInputElement>("Database").value, "");
  assert.equal(screen.getByLabelText<HTMLInputElement>("Username").value, "");
  assert.equal(screen.getByLabelText<HTMLInputElement>("Password").value, "");
  await waitFor(() => assert.ok(screen.queryByRole("alert") === null));
  fireEvent.change(screen.getByLabelText("Username"), {
    target: { value: "reader" },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "password" },
  });
  fireEvent.submit(
    screen.getByRole("button", { name: "Connect & explore" }).closest("form") ??
      assert.fail("Login form missing"),
  );
  await screen.findByRole("main", { name: "Databases" });
  await waitFor(() =>
    assert.equal(
      screen.getByRole<HTMLButtonElement>("button", {
        name: "Close database picker",
      }).disabled,
      false,
    ),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Close database picker" }),
  );
  await screen.findByRole("heading", { name: "Connect to database" });
  assert.ok(screen.queryByRole("main", { name: "Databases" }) === null);
  assert.equal(
    screen.getByLabelText<HTMLInputElement>("Server").value,
    fixture.connection.host,
  );
  assert.equal(screen.getByLabelText<HTMLInputElement>("Password").value, "");
});
