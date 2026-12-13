import { dom } from "../../support/dom.js";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createElement as h } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { fixture } from "../../support/fixtures.js";
import { workspaceState } from "../../support/ui-fixtures.js";
import {
  connectionKey,
  emptyLibrary,
  writeLibrary,
} from "../../../web/workspaces.js";
const { Explorer } = await import("../../../web/Explorer.js");
const { AppearanceProvider } = await import("../../../web/Appearance.js");
afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});

async function click(element: Element) {
  await act(async () => {
    fireEvent.click(element);
  });
}
test("workspace displays failed browser storage without preventing navigation", (t) => {
  t.mock.method(dom.window.Storage.prototype, "getItem", () => {
    throw new Error("Storage blocked");
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  t.after(() => {
    cleanup();
    client.clear();
  });
  render(
    h(
      AppearanceProvider,
      null,
      h(Explorer, {
        queryClient: client,
        graph: fixture,
        busy: false,
        error: "",
        onRefresh: () => {},
        onLogout: () => {},
        onChangeDatabase: () => {},
      }),
    ),
  );
  assert.ok(
    screen
      .getByRole("alert")
      .textContent?.includes("Saved browser data could not be read"),
  );
  fireEvent.click(screen.getByRole("tab", { name: "Source" }));
  assert.ok(
    screen
      .getByLabelText<HTMLTextAreaElement>("Schema JSON source")
      .value.includes("graph_test"),
  );
});

test("access canvas choices reflect role-only, permission-only and unsupported adapters", async (t) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  t.after(() => {
    cleanup();
    client.clear();
  });
  for (const [roles, permissions] of [
    [true, false],
    [false, true],
    [false, false],
  ] as const) {
    const graph = {
      ...fixture,
      provider: {
        ...fixture.provider,
        capabilities: {
          ...fixture.provider.capabilities,
          users: false,
          roles,
          permissions,
        },
      },
    };
    const identity = connectionKey(graph.connection);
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
    const view = render(
      h(
        AppearanceProvider,
        null,
        h(Explorer, {
          queryClient: client,
          graph,
          busy: false,
          error: "",
          onRefresh: () => {},
          onLogout: () => {},
          onChangeDatabase: () => {},
        }),
      ),
    );
    await click(screen.getByRole("button", { name: "Layout" }));
    await click(screen.getByRole("menuitem", { name: "Canvas" }));
    assert.equal(
      screen.queryAllByRole("menuitemradio", {
        name: "Users, roles and permissions",
      }).length,
      roles || permissions ? 1 : 0,
    );
    view.unmount();
    client.clear();
  }
});

test("rapid repeated reference activation opens one tab before the next render", async (t) => {
  const graph = fixture;
  const identity = connectionKey(graph.connection);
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
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      columns: ["id", "owner_id"],
      rows: [["4", "2"]],
      offset: 0,
      limit: 25,
      hasMore: false,
      truncated: false,
    }),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  t.after(() => {
    cleanup();
    client.clear();
  });
  render(
    h(
      AppearanceProvider,
      null,
      h(Explorer, {
        queryClient: client,
        graph,
        busy: false,
        error: "",
        onRefresh: () => {},
        onLogout: () => {},
        onChangeDatabase: () => {},
      }),
    ),
  );
  const open = screen.getByRole("button", { name: "Open orders table tab" });
  await act(async () => {
    fireEvent.click(open);
    fireEvent.click(open);
  });
  assert.equal(screen.getAllByRole("tab", { name: /^orders/ }).length, 1);
  await click(screen.getByRole("button", { name: "Show data" }));
  const reference = await screen.findByRole("link", { name: "2" });
  await act(async () => {
    fireEvent.click(reference);
    fireEvent.click(reference);
  });
  assert.equal(
    screen.getAllByRole("tab", { name: /accounts \[2, 4\]/ }).length,
    1,
  );
});
