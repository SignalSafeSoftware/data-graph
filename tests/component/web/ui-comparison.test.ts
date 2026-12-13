import "../../support/dom.js";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createElement, useState } from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { ComparisonView } from "../../../web/ComparisonView.js";
import { emptyLibrary } from "../../../web/workspaces.js";
import type { Library } from "../../../web/workspaces.js";
import { fixture } from "../../support/fixtures.js";
import { richGraph } from "../../support/ui-fixtures.js";
afterEach(cleanup);

test("snapshot comparison saves, filters changes, exports, downloads and removes a baseline", async (t) => {
  const downloads: string[] = [];
  t.mock.method(
    HTMLAnchorElement.prototype,
    "click",
    function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    },
  );
  t.mock.method(globalThis, "fetch", async () => Response.json(fixture));
  function Harness() {
    const [library, update] = useState<Library>(emptyLibrary());
    return createElement(ComparisonView, {
      graph: richGraph(),
      library,
      update: (change) => {
        update(change);
        return true;
      },
    });
  }
  render(createElement(Harness));
  assert.equal(
    screen.getByRole<HTMLButtonElement>("button", { name: "Save snapshot" })
      .disabled,
    true,
  );
  fireEvent.change(screen.getByLabelText("Snapshot name"), {
    target: { value: " Before upgrade " },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save snapshot" }));
  assert.equal(
    screen.getByLabelText<HTMLInputElement>("Snapshot name").value,
    "",
  );
  const savedOption = screen.getByRole<HTMLOptionElement>("option", {
    name: /Before upgrade/,
  });
  fireEvent.change(screen.getByLabelText("Baseline"), {
    target: { value: savedOption.value },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Compare with current catalog" }),
  );
  await screen.findByText(/Before upgrade → graph_test: 0 differences/);
  fireEvent.click(screen.getByRole("button", { name: "Export comparison" }));
  fireEvent.click(screen.getByRole("button", { name: "Download snapshot" }));
  fireEvent.click(screen.getByRole("button", { name: "Download" }));
  fireEvent.click(screen.getByRole("button", { name: "Remove" }));
  assert.ok(screen.queryByText("Manage snapshots") === null);
  fireEvent.change(screen.getByLabelText("Baseline"), {
    target: { value: "" },
  });
  fireEvent.change(screen.getByLabelText("Baseline database"), {
    target: { value: "older" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Compare with current catalog" }),
  );
  await screen.findByText(/graph_test → graph_test: 8 differences/);
  fireEvent.change(screen.getByLabelText("Change type"), {
    target: { value: "added" },
  });
  assert.ok(screen.getByText(/added · index/));
  fireEvent.change(screen.getByLabelText("Change type"), {
    target: { value: "removed" },
  });
  assert.ok(screen.queryByText(/added · index/) === null);
  assert.deepEqual(downloads, [
    "schema-comparison.json",
    "database-schema.json",
    "database-schema.json",
  ]);
});

test("snapshot imports validate size and structure, preserve failed saves, and surface HTTP failure", async (t) => {
  let saved = emptyLibrary();
  let accepted = false;
  const update = (change: (value: Library) => Library) => {
    saved = change(saved);
    return accepted;
  };
  render(
    createElement(ComparisonView, { graph: fixture, library: saved, update }),
  );
  fireEvent.change(screen.getByLabelText("Snapshot name"), {
    target: { value: "retain" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save snapshot" }));
  assert.equal(
    screen.getByLabelText<HTMLInputElement>("Snapshot name").value,
    "retain",
  );
  const input = screen.getByLabelText("Import snapshot");
  fireEvent.change(input, { target: { files: [] } });
  const invalid = new File(["bad"], "bad.json");
  Object.defineProperty(invalid, "text", { value: async () => "bad" });
  fireEvent.change(input, { target: { files: [invalid] } });
  await screen.findByRole("alert");
  const oversize = new File(["{}"], "big.json");
  Object.defineProperty(oversize, "size", { value: 8_000_001 });
  fireEvent.change(input, { target: { files: [oversize] } });
  const valid = new File([JSON.stringify(fixture)], "");
  Object.defineProperty(valid, "text", {
    value: async () => JSON.stringify(fixture),
  });
  fireEvent.change(input, { target: { files: [valid] } });
  await waitFor(() =>
    assert.equal(saved.snapshots.at(-1)?.name, "Imported snapshot"),
  );
  assert.ok(screen.getByRole("alert"));
  accepted = true;
  fireEvent.change(input, { target: { files: [valid] } });
  await waitFor(() => assert.ok(screen.queryByRole("alert") === null));
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ message: "Database unavailable" }, { status: 400 }),
  );
  fireEvent.change(screen.getByLabelText("Baseline database"), {
    target: { value: "missing" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Compare with current catalog" }),
  );
  await screen.findByText("Database unavailable");
});

test("comparison shows absent current definitions when baseline objects have been removed", async () => {
  render(
    createElement(ComparisonView, {
      graph: { ...fixture, tables: [], foreignKeys: [] },
      library: {
        ...emptyLibrary(),
        snapshots: [{ id: "before", name: "Before removal", graph: fixture }],
      },
      update: () => false,
    }),
  );
  fireEvent.change(screen.getByLabelText("Baseline"), {
    target: { value: "before" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Compare with current catalog" }),
  );
  await screen.findByText(/Before removal → graph_test:/);
  assert.ok(screen.getAllByText("Absent").length >= 3);
  assert.ok(screen.getAllByText(/removed · relation/).length >= 3);
});
