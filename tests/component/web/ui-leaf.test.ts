import { dom, TestResizeObserver } from "../../support/dom.js";
import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { createElement as h, useState } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { DataCellPreview } from "../../../web/DataCellPreview.js";
import { ColumnSettingsTable } from "../../../web/ColumnSettingsTable.js";
import { useColumnOrder } from "../../../web/ColumnOrderGrip.js";
import { GroupColorInput } from "../../../web/GroupColorInput.js";
import { GroupTextInput } from "../../../web/GroupTextInput.js";
import { Login } from "../../../web/Login.js";
import { useWorkspaceLibrary } from "../../../web/useWorkspaceLibrary.js";
import { LIBRARY_KEY } from "../../../web/workspaces.js";
import type { ColumnSetting } from "../../../web/columnSettings.js";
import { fixture } from "../../support/fixtures.js";

const originalBounds = dom.window.HTMLElement.prototype.getBoundingClientRect;
const originalWidth = Object.getOwnPropertyDescriptor(
  dom.window.HTMLElement.prototype,
  "clientWidth",
);
const originalStorage = Object.getOwnPropertyDescriptor(
  globalThis,
  "localStorage",
);
const originalFormData = globalThis.FormData;
afterEach(() => {
  cleanup();
  dom.window.localStorage.clear();
  dom.window.HTMLElement.prototype.getBoundingClientRect = originalBounds;
  if (originalWidth)
    Object.defineProperty(
      dom.window.HTMLElement.prototype,
      "clientWidth",
      originalWidth,
    );
  else Reflect.deleteProperty(dom.window.HTMLElement.prototype, "clientWidth");
  if (originalStorage)
    Object.defineProperty(globalThis, "localStorage", originalStorage);
  globalThis.FormData = originalFormData;
});
function size(width: number): DOMRect {
  return new dom.window.DOMRect(0, 0, width, 20);
}
function previewLayout(available: number, content: number) {
  Object.defineProperty(dom.window.HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => available,
  });
  dom.window.HTMLElement.prototype.getBoundingClientRect = () => size(content);
}

test("cell previews appear only after overflow and preserve JSON and plain-text contents", async () => {
  previewLayout(100, 50);
  const view = render(
    h(DataCellPreview, { value: '{"nested":[1,2]}', name: "payload" }),
  );
  assert.equal(screen.queryByRole("button", { name: "Preview payload" }), null);
  previewLayout(100, 200);
  act(() => TestResizeObserver.resize());
  fireEvent.click(screen.getByRole("button", { name: "Preview payload" }));
  assert.equal(
    await screen
      .findByRole("heading", { name: "payload" })
      .then((el) => el.textContent),
    "payload",
  );
  assert.equal(
    document.querySelector("pre")?.textContent,
    '{\n  "nested": [\n    1,\n    2\n  ]\n}',
  );
  fireEvent.click(screen.getByRole("button", { name: "Close preview" }));
  await waitFor(() => assert.equal(screen.queryByRole("dialog"), null));
  view.rerender(h(DataCellPreview, { value: "multi\nline", name: "notes" }));
  fireEvent.click(screen.getByRole("button", { name: "Preview notes" }));
  assert.equal(document.querySelector("pre")?.textContent, "multi\nline");
  fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
  await waitFor(() => assert.equal(screen.queryByRole("dialog"), null));
  previewLayout(300, 20);
  act(() => TestResizeObserver.resize());
  assert.equal(screen.queryByRole("button", { name: "Preview notes" }), null);
  view.unmount();
  assert.equal(TestResizeObserver.observers.size, 0);
});

test("null, empty and unmeasured cells do not offer previews and references retain navigation", () => {
  previewLayout(0, 500);
  const opened: string[] = [];
  const reference = {
    tableId: "a/b",
    label: "accounts",
    open: (id: string) => opened.push(id),
  };
  const view = render(
    h(DataCellPreview, { value: "4", name: "id", reference }),
  );
  assert.equal(screen.queryByRole("button"), null);
  const link = screen.getByRole("link", { name: "4" });
  assert.equal(link.getAttribute("href"), "#table/a%2Fb");
  fireEvent.click(link);
  assert.deepEqual(opened, ["a/b"]);
  previewLayout(5, 500);
  view.rerender(h(DataCellPreview, { value: null, name: "id", reference }));
  assert.equal(screen.getByText("NULL").textContent, "NULL");
  assert.equal(screen.queryByRole("link"), null);
  assert.equal(screen.queryByRole("button"), null);
  view.rerender(h(DataCellPreview, { value: "", name: "id" }));
  assert.ok(screen.getByText("(empty)"));
  assert.equal(screen.queryByRole("button"), null);
});

const columns: ColumnSetting[] = [
  { name: "id", shown: true, alias: "", sizing: "auto", width: 200 },
  {
    name: "description",
    shown: false,
    alias: "Summary",
    sizing: "fixed",
    width: 320,
  },
];
function ColumnEditor() {
  const [value, setValue] = useState(columns);
  return h(ColumnSettingsTable, { columns: value, onChange: setValue });
}
test("column settings preserve mixed selection, aliases, width bounds and keyboard ordering", async () => {
  dom.window.HTMLElement.prototype.getBoundingClientRect = () => size(80);
  const style = document.createElement("style");
  style.textContent =
    ".column-name-cell {padding-left: 4px; padding-right: 4px;}";
  document.head.append(style);
  try {
    render(h(ColumnEditor));
    const all = screen.getByRole<HTMLInputElement>("checkbox", {
      name: "Select all columns",
    });
    assert.equal(all.indeterminate, true);
    fireEvent.click(all);
    assert.equal(
      screen.getByRole<HTMLInputElement>("checkbox", {
        name: "Show description",
      }).checked,
      true,
    );
    fireEvent.click(screen.getByRole("checkbox", { name: "Show id" }));
    assert.equal(all.indeterminate, true);
    fireEvent.change(screen.getByRole("textbox", { name: "Alias for id" }), {
      target: { value: "Identifier" },
    });
    assert.equal(
      screen.getByRole<HTMLInputElement>("textbox", { name: "Alias for id" })
        .value,
      "Identifier",
    );
    fireEvent.change(screen.getByRole("combobox", { name: "Size for id" }), {
      target: { value: "fixed" },
    });
    const width = screen.getByRole<HTMLInputElement>("spinbutton", {
      name: "Width for id",
    });
    for (const invalid of ["", "39", "10001"]) {
      fireEvent.change(width, { target: { value: invalid } });
      assert.equal(width.value, "200");
    }
    fireEvent.change(width, { target: { value: "640" } });
    assert.equal(width.value, "640");
    fireEvent.change(screen.getByRole("combobox", { name: "Size for id" }), {
      target: { value: "fill" },
    });
    assert.equal(
      screen.queryByRole("spinbutton", { name: "Width for id" }),
      null,
    );
    const idGrip = screen.getByRole("button", { name: "Move id column" });
    fireEvent.keyDown(idGrip, { key: "Enter" });
    assert.equal(screen.getByRole("status").textContent, "");
    fireEvent.keyDown(idGrip, { key: "ArrowUp" });
    assert.equal(screen.getByRole("status").textContent, "");
    fireEvent.keyDown(idGrip, { key: "ArrowDown" });
    assert.match(
      screen.getByRole("status").textContent ?? "",
      /id moved to position 2 of 2/,
    );
    assert.deepEqual(
      screen.getAllByRole("rowheader").map((el) => el.textContent),
      ["description", "id"],
    );
    await waitFor(() => assert.equal(document.activeElement === idGrip, true));
    assert.equal(
      screen.getByRole<HTMLTableElement>("table", {
        name: "Data table column settings",
      }).style.tableLayout,
      "fixed",
    );
  } finally {
    style.remove();
  }
});

test("column ordering ignores unrelated drops and resets drag feedback", () => {
  const moved: string[][] = [];
  function OrderHarness() {
    const order = useColumnOrder(null, (source, target) =>
      moved.push([source, target]),
    );
    return h(
      "div",
      null,
      order.feedback,
      h(
        "table",
        null,
        h(
          "tbody",
          null,
          h(
            "tr",
            { ...order.row("target") },
            h("td", null, order.grip("source")),
          ),
        ),
      ),
      h("button", { onClick: order.reset }, "Reset"),
    );
  }
  render(h(OrderHarness));
  const grip = screen.getByRole("button", { name: "Move source column" });
  const row = screen.getByRole("row");
  const payload = new Map<string, string>();
  const dataTransfer = {
    effectAllowed: "",
    dropEffect: "",
    setData: (key: string, value: string) => payload.set(key, value),
  };
  fireEvent.dragOver(row, { dataTransfer });
  fireEvent.drop(row, { dataTransfer });
  assert.deepEqual(moved, []);
  fireEvent.keyDown(grip, { key: "ArrowDown" });
  fireEvent.dragStart(grip, { dataTransfer });
  assert.equal(dataTransfer.effectAllowed, "move");
  assert.equal(payload.get("text/plain"), "source");
  fireEvent.dragOver(row, { dataTransfer });
  assert.equal(row.dataset.dragOver, "true");
  fireEvent.drop(row, { dataTransfer });
  assert.deepEqual(moved, [["source", "target"]]);
  assert.match(screen.getByRole("status").textContent ?? "", /position 0 of 0/);
  fireEvent.dragStart(grip, { dataTransfer });
  fireEvent.dragEnd(grip, { dataTransfer });
  fireEvent.click(screen.getByRole("button", { name: "Reset" }));
  assert.equal(screen.getByRole("status").textContent, "");
  assert.equal(row.dataset.dragOver, undefined);
  cleanup();
  render(
    h(ColumnSettingsTable, {
      columns: [],
      onChange: () => assert.fail("empty settings cannot edit a column"),
    }),
  );
  assert.equal(
    screen.getByRole<HTMLInputElement>("checkbox", {
      name: "Select all columns",
    }).checked,
    false,
  );
});

test("group inputs commit changed names on blur and emit selected Bootstrap colors", () => {
  const commits: string[] = [];
  const view = render(
    h(GroupTextInput, {
      label: "Prefix",
      value: "app_",
      maxLength: 128,
      onCommit: (value) => commits.push(value),
    }),
  );
  const text = screen.getByRole("textbox", { name: "Prefix" });
  fireEvent.blur(text);
  assert.equal(commits.length, 0);
  fireEvent.change(text, { target: { value: "account_" } });
  fireEvent.blur(text);
  assert.deepEqual(commits, ["account_"]);
  view.rerender(
    h(GroupColorInput, {
      label: "Background",
      value: "primary",
      onChange: (value) => commits.push(value),
    }),
  );
  const select = screen.getByRole<HTMLSelectElement>("combobox", {
    name: "Background",
  });
  assert.match(select.className, /text-bg-primary/);
  fireEvent.change(select, { target: { value: "warning" } });
  assert.equal(commits.at(-1), "warning");
  view.rerender(
    h(GroupColorInput, {
      label: "Foreground",
      value: "",
      foreground: true,
      onChange: (value) => commits.push(value),
    }),
  );
  assert.ok(screen.getByRole("option", { name: "Automatic contrast" }));
  assert.equal(
    screen.getByRole("combobox").className.includes("text-bg-"),
    false,
  );
});

test("login retains nonsecret connection fields, clears submitted passwords and changes adapter ports", async () => {
  globalThis.FormData = dom.window.FormData;
  const submitted: unknown[] = [];
  let canceled = 0;
  const props = {
    defaultServer: "fallback",
    busy: false,
    error: "",
    onLogin: async (input: unknown) => {
      submitted.push(input);
    },
  };
  const view = render(h(Login, props));
  assert.equal(
    screen.getByRole<HTMLInputElement>("textbox", { name: "Server" }).value,
    "fallback",
  );
  assert.equal(
    screen.getByRole<HTMLInputElement>("textbox", { name: "Database" })
      .required,
    false,
  );
  fireEvent.change(screen.getByRole("combobox", { name: "Adapter" }), {
    target: { value: "mysql" },
  });
  assert.equal(
    screen.getByRole<HTMLInputElement>("spinbutton", { name: "Port" }).value,
    "3306",
  );
  fireEvent.change(screen.getByRole("spinbutton", { name: "Port" }), {
    target: { value: "3307" },
  });
  fireEvent.change(screen.getByRole("textbox", { name: "Username" }), {
    target: { value: "root" },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "secret" },
  });
  fireEvent.change(
    screen.getByRole("combobox", { name: "Connection security" }),
    { target: { value: "verify-full" } },
  );
  fireEvent.submit(
    screen.getByRole("button", { name: /Connect & explore/ }).closest("form") ??
      assert.fail("missing login form"),
  );
  await waitFor(() => assert.equal(submitted.length, 1));
  assert.deepEqual(submitted[0], {
    adapter: "mysql",
    host: "fallback",
    port: 3307,
    database: "",
    username: "root",
    password: "secret",
    tls: "verify-full",
  });
  assert.equal(screen.getByLabelText<HTMLInputElement>("Password").value, "");
  view.rerender(
    h(Login, {
      ...props,
      connection: fixture.connection,
      busy: true,
      error: "Disconnected",
      onCancel: () => {
        canceled++;
      },
    }),
  );
  assert.ok(screen.getByRole("heading", { name: "Change database" }));
  assert.equal(screen.getByRole("alert").textContent, "Disconnected");
  assert.equal(
    screen.getByRole<HTMLInputElement>("textbox", { name: "Database" }).value,
    fixture.connection.database,
  );
  assert.equal(
    screen.getByRole("button", { name: /Connecting/ }).closest("fieldset")
      ?.disabled,
    true,
  );
  view.rerender(
    h(Login, {
      ...props,
      connection: fixture.connection,
      onCancel: () => {
        canceled++;
      },
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  assert.equal(canceled, 1);
});

test("workspace library synchronizes storage events and reports failed reads and writes", () => {
  function LibraryHarness() {
    const { library, storageError, update } = useWorkspaceLibrary();
    return h(
      "div",
      null,
      h("span", null, library.diagrams.length),
      h("p", { role: "status" }, storageError),
      h(
        "button",
        { onClick: () => update((current) => ({ ...current, diagrams: [] })) },
        "Save",
      ),
    );
  }
  const view = render(h(LibraryHarness));
  assert.equal(screen.getByRole("status").textContent, "");
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  assert.ok(localStorage.getItem(LIBRARY_KEY));
  localStorage.setItem(LIBRARY_KEY, "broken");
  act(() =>
    window.dispatchEvent(
      new dom.window.StorageEvent("storage", { key: "other" }),
    ),
  );
  assert.equal(screen.getByRole("status").textContent, "");
  act(() =>
    window.dispatchEvent(
      new dom.window.StorageEvent("storage", { key: LIBRARY_KEY }),
    ),
  );
  assert.match(
    screen.getByRole("status").textContent ?? "",
    /could not be read/,
  );
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  assert.match(screen.getByRole("status").textContent ?? "", /Could not save/);
  localStorage.removeItem(LIBRARY_KEY);
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  assert.equal(screen.getByRole("status").textContent, "");
  view.unmount();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get: () => {
      throw new Error("Storage denied");
    },
  });
  render(h(LibraryHarness));
  assert.match(
    screen.getByRole("status").textContent ?? "",
    /could not be read/,
  );
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  assert.match(screen.getByRole("status").textContent ?? "", /Could not save/);
});

test("saved login defaults submit with local TLS disabled and no password retained", async () => {
  const submitted: unknown[] = [];
  render(
    h(Login, {
      defaultServer: "ignored",
      connection: fixture.connection,
      busy: false,
      error: "",
      onLogin: async (input) => {
        submitted.push(input);
      },
    }),
  );
  assert.equal(
    screen.getByRole<HTMLInputElement>("spinbutton", { name: "Port" }).value,
    "5432",
  );
  assert.equal(
    screen.getByRole<HTMLSelectElement>("combobox", { name: "Adapter" }).value,
    "postgresql",
  );
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "again" },
  });
  fireEvent.submit(
    screen.getByRole("button", { name: /Connect & explore/ }).closest("form") ??
      assert.fail("Missing form"),
  );
  await waitFor(() => assert.equal(submitted.length, 1));
  assert.deepEqual(submitted[0], {
    adapter: "postgresql",
    host: fixture.connection.host,
    port: 5432,
    database: fixture.connection.database,
    username: fixture.connection.username,
    password: "again",
    tls: "disable",
  });
  assert.equal(screen.getByLabelText<HTMLInputElement>("Password").value, "");
});

test("a resize notification queued before unmount safely ignores cleared cell content", () => {
  const originalObserver = globalThis.ResizeObserver;
  let notify: () => void = () =>
    assert.fail("Resize observation not registered");
  let disconnected = 0;
  class QueuedResizeObserver implements ResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      notify = () => callback([], this);
    }
    observe() {}
    unobserve() {}
    disconnect() {
      disconnected++;
    }
  }
  globalThis.ResizeObserver = QueuedResizeObserver;
  previewLayout(100, 200);
  try {
    const view = render(
      h(DataCellPreview, { value: "overflowing content", name: "notes" }),
    );
    assert.ok(screen.getByRole("button", { name: "Preview notes" }));
    view.unmount();
    assert.equal(disconnected, 1);
    act(() => notify());
    assert.ok(screen.queryByRole("button", { name: "Preview notes" }) === null);
    assert.ok(screen.queryByRole("dialog") === null);
  } finally {
    globalThis.ResizeObserver = originalObserver;
  }
});

test("login submission treats omitted text controls as empty and clears credentials", async () => {
  const submitted: unknown[] = [];
  render(
    h(Login, {
      defaultServer: "localhost",
      busy: false,
      error: "",
      onLogin: async (input) => {
        submitted.push(input);
      },
    }),
  );
  for (const name of ["Server", "Database", "Username"]) {
    screen.getByLabelText<HTMLInputElement>(name).disabled = true;
  }
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "secret" },
  });
  const form = screen
    .getByRole("button", { name: /Connect & explore/ })
    .closest("form");
  assert.ok(form);
  fireEvent.submit(form);
  await waitFor(() => assert.equal(submitted.length, 1));
  assert.deepEqual(submitted[0], {
    adapter: "postgresql",
    host: "",
    port: 5432,
    database: "",
    username: "",
    password: "secret",
    tls: "disable",
  });
  assert.equal(screen.getByLabelText<HTMLInputElement>("Password").value, "");
});

test("queued column measurements tolerate a name target detached before observer delivery", () => {
  const originalObserver = globalThis.ResizeObserver;
  let notify: () => void = () => assert.fail("No resize callback registered");
  class QueuedColumnObserver implements ResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      notify = () => callback([], this);
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver = QueuedColumnObserver;
  try {
    const view = render(
      h(ColumnSettingsTable, {
        columns: [
          { name: "id", alias: "", shown: true, sizing: "auto", width: 100 },
        ],
        onChange: () => assert.fail("Measurement must not edit preferences"),
      }),
    );
    const text = view.container.querySelector(".column-name-text");
    assert.ok(text);
    text.remove();
    act(() => notify());
    assert.ok(
      screen.getByRole("table", { name: "Data table column settings" }),
    );
  } finally {
    cleanup();
    globalThis.ResizeObserver = originalObserver;
  }
});
