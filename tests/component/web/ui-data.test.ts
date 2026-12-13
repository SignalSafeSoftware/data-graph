import "../../support/dom.js";
import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { createElement as h } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { SqlView } from "../../../web/SqlView.js";
import { TableDataView } from "../../../web/DataView.js";
import { TableTab } from "../../../web/TableTab.js";
import { DatabaseSelectionTable } from "../../../web/DatabaseSelectionTable.js";
import { DatabaseDialog } from "../../../web/DatabaseDialog.js";
import type { DatabaseChoice } from "../../../shared/contracts/connection.js";
import type { TableFilter } from "@signalsafe/data-table/configuration";
import type { Selection } from "../../../web/selection.js";
import { fixture } from "../../support/fixtures.js";
const originalFetch = globalThis.fetch;
const clients: QueryClient[] = [];
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((value) => value.clear());
  globalThis.fetch = originalFetch;
  localStorage.clear();
});
function client() {
  const value = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  clients.push(value);
  return value;
}
function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
function deferred<T>() {
  let resolve: (value: T) => void = () =>
    assert.fail("Deferred promise not initialized");
  let reject: (reason: unknown) => void = () =>
    assert.fail("Deferred promise not initialized");
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

test("SQL execution validates input, suppresses concurrent submissions, reports failures and restores editor focus", async () => {
  const pending = deferred<Response>();
  const submitted: unknown[] = [];
  globalThis.fetch = async (_url, init) => {
    submitted.push(JSON.parse(String(init?.body)));
    return pending.promise;
  };
  render(
    h(SqlView, {
      connection: fixture.connection,
      queryClient: client(),
      active: true,
    }),
  );
  const editor = screen.getByRole<HTMLTextAreaElement>("textbox", {
    name: "SQL query",
  });
  fireEvent.change(editor, { target: { value: "  " } });
  fireEvent.keyDown(editor, { key: "Enter", ctrlKey: true });
  assert.match(screen.getByRole("alert").textContent ?? "", /Enter a query/);
  fireEvent.change(editor, { target: { value: "x".repeat(20001) } });
  fireEvent.keyDown(editor, { key: "Enter", metaKey: true });
  assert.equal(submitted.length, 0);
  fireEvent.change(editor, { target: { value: "SELECT * FROM missing;" } });
  editor.focus();
  fireEvent.keyDown(editor, { key: "Enter", ctrlKey: true });
  fireEvent.keyDown(editor, { key: "Enter", ctrlKey: true });
  assert.equal(submitted.length, 1);
  assert.equal(
    screen.getByRole<HTMLButtonElement>("button", { name: "Run query" })
      .disabled,
    true,
  );
  assert.ok(screen.getAllByText("Executing query…").length > 0);
  await act(async () =>
    pending.resolve(response({ message: "Table missing" }, 400)),
  );
  assert.equal((await screen.findByRole("alert")).textContent, "Table missing");
  assert.equal(document.activeElement === editor, true);
  fireEvent.keyDown(editor, { key: "Enter" });
  assert.equal(submitted.length, 1);
});

test("SQL results describe singular, complete and partial result sets, render NULL and refresh the last query", async () => {
  let requests = 0;
  const replies = [
    {
      columns: ["example"],
      rows: [[null]],
      hasMore: false,
      truncated: false,
      durationMs: 4.6,
    },
    {
      columns: ["example"],
      rows: [["1"], ["2"]],
      hasMore: true,
      truncated: true,
      durationMs: 10,
    },
    {
      columns: ["example"],
      rows: [],
      hasMore: false,
      truncated: false,
      durationMs: 0,
    },
  ];
  globalThis.fetch = async () => response(replies[requests++]);
  const view = render(
    h(SqlView, {
      connection: fixture.connection,
      queryClient: client(),
      active: true,
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Run query" }));
  assert.ok(await screen.findByText("1 row returned in 5 ms."));
  assert.ok(await screen.findByText("NULL"));
  await waitFor(() =>
    assert.equal(
      document.activeElement?.getAttribute("aria-label"),
      "Run query",
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
  assert.ok(
    await screen.findByText(
      /2 rows returned in 10 ms.*More rows exist.*Long cell values/,
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "Run query" }));
  assert.ok(await screen.findByText("0 rows returned in 0 ms."));
  view.rerender(
    h(SqlView, {
      connection: fixture.connection,
      queryClient: client(),
      active: false,
    }),
  );
  assert.equal(
    screen.getByRole<HTMLButtonElement>("button", { name: "Run query" })
      .disabled,
    true,
  );
});

test("table data links composite references and applies, cancels and restores column settings", async () => {
  const table = fixture.tables[1];
  assert.ok(table);
  const requests: unknown[] = [];
  globalThis.fetch = async (_url, init) => {
    requests.push(JSON.parse(String(init?.body)));
    return response({
      columns: ["id", "owner_id"],
      rows: [
        ["10", "2"],
        ["11", null],
        ["", null],
      ],
      offset: 0,
      limit: 25,
      hasMore: false,
      truncated: false,
    });
  };
  const opened: { id: string; filters: readonly TableFilter[] }[] = [];
  const scope = {
    application: "database-graph",
    user: "reader",
    company: "tests",
  };
  const props = {
    table,
    graph: fixture,
    onOpenTable: (id: string, filters: readonly TableFilter[]) =>
      opened.push({ id, filters }),
    referenceFilters: undefined,
    queryClient: client(),
    scope,
    active: true,
    revision: "one",
    caption: "orders data",
    toolbarButtons: (show: () => void) =>
      h("button", { onClick: show }, "Show rows"),
  };
  render(h(TableDataView, props));
  fireEvent.click(await screen.findByRole("link", { name: "2" }));
  assert.equal(opened[0]?.id, "1");
  assert.deepEqual(
    opened[0]?.filters.map((filter) => [filter.column, filter.value]),
    [
      ["id", "2"],
      ["owner_id", "10"],
    ],
  );
  assert.ok(screen.getByText("(empty)"));
  assert.equal(screen.queryByRole("link", { name: "11" }) === null, true);
  fireEvent.click(screen.getByRole("button", { name: "Column settings" }));
  const alias = await screen.findByRole("textbox", { name: "Alias for id" });
  fireEvent.change(alias, { target: { value: "Identifier" } });
  fireEvent.click(
    screen.getByRole("button", { name: "Cancel column settings" }),
  );
  assert.equal(
    screen.queryByRole("textbox", { name: "Alias for id" }) === null,
    true,
  );
  fireEvent.click(screen.getByRole("button", { name: "Column settings" }));
  assert.equal(
    screen.getByRole<HTMLInputElement>("textbox", { name: "Alias for id" })
      .value,
    "",
  );
  fireEvent.change(screen.getByRole("textbox", { name: "Alias for id" }), {
    target: { value: "Identifier" },
  });
  fireEvent.change(screen.getByRole("combobox", { name: "Size for id" }), {
    target: { value: "fixed" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Apply column settings" }),
  );
  assert.ok(await screen.findByRole("columnheader", { name: /Identifier/ }));
  await waitFor(() =>
    assert.equal(
      document.activeElement?.getAttribute("aria-label"),
      "Column settings",
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "Column settings" }));
  fireEvent.click(screen.getByRole("button", { name: "Show rows" }));
  assert.equal(
    screen.queryByRole("textbox", { name: "Alias for id" }) === null,
    true,
  );
  fireEvent.click(screen.getByRole("button", { name: "Column settings" }));
  fireEvent.click(screen.getByRole("button", { name: "Column settings" }));
  assert.equal(
    screen.queryByRole("textbox", { name: "Alias for id" }) === null,
    true,
  );
  assert.equal(requests.length > 0, true);
  cleanup();
  render(
    h(TableDataView, {
      ...props,
      table: { ...table, columns: [] },
      referenceFilters: [{ column: "id", operator: "equals", value: "4" }],
    }),
  );
  assert.ok(screen.getByText("No columns available."));
});

test("table schema activation selects the clicked column and view changes close draft settings", async () => {
  const table = fixture.tables[0];
  assert.ok(table);
  globalThis.fetch = async () =>
    response({
      columns: ["id", "owner_id"],
      rows: [["1", null]],
      offset: 0,
      limit: 25,
      hasMore: false,
      truncated: false,
    });
  const selected: Selection[] = [];
  render(
    h(TableTab, {
      table,
      graph: fixture,
      grouping: { enabled: false, colorTables: false, rules: [] },
      queryClient: client(),
      active: true,
      onSelect: (value) => selected.push(value),
      onOpenTable: () => assert.fail("not a reference"),
      referenceFilters: undefined,
    }),
  );
  const data = document.querySelector<HTMLElement>(".data-table-view");
  assert.ok(data);
  fireEvent.click(
    within(data).getByRole("button", { name: "Column settings" }),
  );
  fireEvent.click(within(data).getByRole("button", { name: "Show schema" }));
  const schema = document.querySelector<HTMLElement>(".schema-table-view");
  assert.ok(schema);
  fireEvent.click(within(schema).getByRole("button", { name: "Show schema" }));
  assert.equal(schema.hidden, false);
  const column = await within(schema).findByText("owner_id", { exact: true });
  fireEvent.click(column.closest(".ag-cell") ?? column);
  await waitFor(() => assert.equal(selected.length, 1));
  assert.deepEqual(selected, [
    { kind: "column", tableId: table.id, column: "owner_id" },
  ]);
  fireEvent.click(within(schema).getByRole("button", { name: "Show data" }));
  assert.equal(
    within(data).queryByRole("textbox", { name: "Alias for id" }) === null,
    true,
  );
  fireEvent.click(within(data).getByRole("button", { name: "Show data" }));
  await act(async () => {
    fireEvent.click(within(data).getByRole("button", { name: "Show schema" }));
  });
});

const databases: DatabaseChoice[] = [
  {
    name: "current",
    owner: "reader",
    relations: 2,
    available: true,
    current: true,
    tables: 2,
    schemas: 1,
  },
  {
    name: "other",
    owner: "reader",
    relations: 0,
    available: true,
    current: false,
    tables: 0,
    schemas: 0,
  },
  {
    name: "closed",
    owner: "admin",
    relations: null,
    available: false,
    current: false,
    tables: null,
    schemas: null,
  },
];
test("database selection uses links only for accessible databases and disables navigation while inactive", async () => {
  const selected: string[] = [];
  let closed = 0;
  let refreshed = 0;
  const queryClient = client();
  const props = {
    connection: fixture.connection,
    queryClient,
    databases,
    showCurrentDatabase: false,
    active: true,
    loading: false,
    onSelect: async (name: string) => {
      selected.push(name);
    },
    onRefresh: () => {
      refreshed++;
    },
    onClose: () => {
      closed++;
    },
  };
  const view = render(h(DatabaseSelectionTable, props));
  fireEvent.click(await screen.findByRole("link", { name: "other" }));
  assert.deepEqual(selected, ["other"]);
  assert.ok(screen.getByText("Unavailable"));
  assert.equal(screen.queryByRole("link", { name: "closed" }) === null, true);
  assert.equal(screen.getAllByText("—").length, 2);
  assert.equal(screen.queryByText("Current") === null, true);
  fireEvent.click(
    screen.getByRole("button", { name: "Close database picker" }),
  );
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
  });
  assert.equal(closed, 1);
  assert.equal(refreshed, 1);
  view.rerender(
    h(DatabaseSelectionTable, {
      ...props,
      showCurrentDatabase: true,
      active: false,
    }),
  );
  assert.ok(screen.getByText("Current"));
  const current = screen.getByRole("link", { name: "current" });
  assert.equal(current.getAttribute("tabindex"), "-1");
  fireEvent.click(current);
  assert.equal(selected.length, 1);
  view.rerender(h(DatabaseSelectionTable, { ...props, loading: true }));
  assert.ok(screen.getByText("Loading databases and table counts…"));
});

test("database page handles loading, failed selection, refresh and an inline new connection", async () => {
  const loading = deferred<Response>();
  let calls = 0;
  let close = 0;
  globalThis.fetch = async () => {
    calls++;
    return calls === 1 ? loading.promise : response(databases);
  };
  const props = {
    queryClient: client(),
    graph: fixture,
    hasSelectedDatabase: false,
    busy: false,
    error: "Parent error",
    onClose: () => {
      close++;
    },
    onSelect: async () => {
      throw new Error("Selection refused");
    },
    onLogin: async () => {},
  };
  render(h(DatabaseDialog, props));
  assert.equal(screen.getByRole("alert").textContent, "Parent error");
  assert.ok(screen.getByText("Loading databases and table counts…"));
  await act(async () => loading.resolve(response(databases)));
  fireEvent.click(await screen.findByRole("link", { name: "other" }));
  assert.equal(
    (await screen.findByRole("alert")).textContent,
    "Selection refused",
  );
  fireEvent.click(screen.getByRole("button", { name: "New connection" }));
  assert.ok(screen.getByRole("heading", { name: "Change database" }));
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  assert.ok(screen.getByRole("button", { name: "New connection" }));
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
  await waitFor(() => assert.equal(calls, 2));
  await waitFor(() =>
    assert.equal(
      screen.queryByText("Loading databases and table counts…") === null,
      true,
    ),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Close database picker" }),
  );
  assert.equal(close, 1);
});

test("database fetch errors are reported, successful selection completes and cleanup aborts outstanding requests", async () => {
  globalThis.fetch = async () => {
    throw new Error("Server unavailable");
  };
  const props = {
    queryClient: client(),
    graph: {
      ...fixture,
      connection: { ...fixture.connection, tls: "verify-full" as const },
    },
    hasSelectedDatabase: true,
    busy: false,
    error: "",
    onClose: () => {},
    onSelect: async () => {},
    onLogin: async () => {},
  };
  const view = render(h(DatabaseDialog, props));
  assert.equal(
    (await screen.findByRole("alert")).textContent,
    "Server unavailable",
  );
  assert.equal(
    screen.getByRole<HTMLInputElement>("textbox", {
      name: "Connection security",
    }).value,
    "TLS · verify server certificate",
  );
  globalThis.fetch = async () => response(databases);
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
  fireEvent.click(await screen.findByRole("link", { name: "other" }));
  await waitFor(() =>
    assert.equal(
      screen.getByRole<HTMLButtonElement>("button", { name: "New connection" })
        .disabled,
      false,
    ),
  );
  view.unmount();
  const pending = deferred<Response>();
  let signal: AbortSignal | undefined;
  globalThis.fetch = async (_url, init) => {
    signal = init?.signal ?? undefined;
    return pending.promise;
  };
  const unmounted = render(h(DatabaseDialog, props));
  unmounted.unmount();
  assert.equal(signal?.aborted, true);
  await act(async () => pending.reject(new Error("Aborted")));
});

test("schema refresh adds a default-sized column while retaining applied aliases", async () => {
  const table = fixture.tables[0];
  assert.ok(table);
  let names = table.columns.map((column) => column.name);
  globalThis.fetch = async () =>
    response({
      columns: names,
      rows: [names.map((name) => (name === "extra" ? "new value" : "1"))],
      offset: 0,
      limit: 25,
      hasMore: false,
      truncated: false,
    });
  const props = {
    table,
    graph: fixture,
    onOpenTable: () => {},
    referenceFilters: undefined,
    queryClient: client(),
    scope: { application: "refresh", user: "reader", company: "test" },
    active: true,
    revision: "before",
    caption: "accounts data",
    toolbarButtons: () => null,
  };
  const view = render(h(TableDataView, props));
  await screen.findByRole("columnheader", { name: /owner_id/ });
  fireEvent.click(screen.getByRole("button", { name: "Column settings" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Alias for id" }), {
    target: { value: "Identifier" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Apply column settings" }),
  );
  await screen.findByRole("columnheader", { name: /Identifier/ });
  const first = table.columns[0];
  assert.ok(first);
  const refreshed = {
    ...table,
    columns: [...table.columns, { ...first, name: "extra", primaryKey: false }],
  };
  names = refreshed.columns.map((column) => column.name);
  view.rerender(
    h(TableDataView, {
      ...props,
      table: refreshed,
      graph: {
        ...fixture,
        tables: fixture.tables.map((item) =>
          item.id === table.id ? refreshed : item,
        ),
      },
      revision: "after",
    }),
  );
  assert.ok(await screen.findByRole("columnheader", { name: /extra/ }));
  assert.ok(await screen.findByText("new value"));
  assert.ok(screen.getByRole("columnheader", { name: /Identifier/ }));
  fireEvent.click(screen.getByRole("button", { name: "Column settings" }));
  assert.equal(
    screen.getByRole<HTMLSelectElement>("combobox", { name: "Size for extra" })
      .value,
    "auto",
  );
  assert.equal(
    screen.getByRole<HTMLInputElement>("textbox", { name: "Alias for id" })
      .value,
    "Identifier",
  );
});
