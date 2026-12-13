import "../../support/dom.js";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createElement } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Selection } from "../../../web/selection.js";
import { HealthView } from "../../../web/HealthView.js";
import { DependencyView } from "../../../web/DependencyView.js";
import { DependencyItems } from "../../../web/DependencyPanel.js";
import { AccessAnalysisView } from "../../../web/AccessAnalysisView.js";
import { richGraph } from "../../support/ui-fixtures.js";
import { fixture } from "../../support/fixtures.js";
afterEach(cleanup);

test("health findings navigate to exact constraint/index/table and retain unknown statistics", () => {
  const graph = richGraph();
  const selected: Selection[] = [];
  const view = render(
    createElement(HealthView, {
      graph,
      onSelect: (value) => selected.push(value),
    }),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Unvalidated constraint" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Invalid index" }));
  fireEvent.click(screen.getByRole("button", { name: "public.accounts" }));
  fireEvent.click(screen.getByRole("button", { name: "account_idx" }));
  assert.deepEqual(selected, [
    { kind: "constraint", tableId: "1", objectId: "check" },
    { kind: "index", tableId: "1", objectId: "idx" },
    { kind: "table", tableId: "1" },
    { kind: "index", tableId: "1", objectId: "idx" },
  ]);
  assert.ok(screen.getAllByText("Unknown").length >= 3);
  assert.ok(screen.getByText("No"));
  assert.ok(screen.getByText("Yes"));
  view.rerender(
    createElement(HealthView, { graph: fixture, onSelect: () => {} }),
  );
  assert.ok(screen.getByText("No findings from the available checks."));
  view.rerender(
    createElement(HealthView, {
      graph: {
        ...fixture,
        provider: {
          ...fixture.provider,
          capabilities: { ...fixture.provider.capabilities, health: false },
        },
      },
      onSelect: () => {},
    }),
  );
  assert.ok(
    screen.getByText("Health statistics are not supported by this adapter."),
  );
});

test("dependency depth and both directions navigate to owning entities", () => {
  const graph = richGraph();
  const selected: Selection[] = [];
  const view = render(
    createElement(DependencyView, {
      graph,
      selection: { kind: "database" },
      onSelect: (value) => selected.push(value),
    }),
  );
  assert.ok(screen.getByText(/Select a table, view/));
  view.rerender(
    createElement(DependencyView, {
      graph,
      selection: { kind: "table", tableId: "1" },
      onSelect: (value) => selected.push(value),
    }),
  );
  fireEvent.change(screen.getByLabelText("Depth"), { target: { value: "8" } });
  fireEvent.click(screen.getByRole("button", { name: "public.orders" }));
  fireEvent.click(
    screen.getByRole("button", { name: "public.accounts.reader_policy" }),
  );
  assert.deepEqual(selected, [
    { kind: "table", tableId: "2" },
    { kind: "object", objectId: "policy" },
  ]);
  view.rerender(
    createElement(DependencyView, {
      graph: {
        ...graph,
        provider: {
          ...graph.provider,
          capabilities: { ...graph.provider.capabilities, dependencies: false },
        },
      },
      selection: { kind: "database" },
      onSelect: (value) => selected.push(value),
    }),
  );
  assert.ok(
    screen.getByText("Dependency inspection is not supported by this adapter."),
  );
});

test("PostgreSQL access analysis follows selected principals, grant paths and row security", () => {
  const graph = richGraph();
  const selected: Selection[] = [];
  const view = render(
    createElement(AccessAnalysisView, {
      graph,
      onSelect: (value) => selected.push(value),
    }),
  );
  assert.ok(screen.getByText("Visible roles only"));
  assert.ok(screen.getByText(/Row security is enabled and may restrict rows/));
  fireEvent.click(
    screen.getByRole("button", { name: "accounts.reader_policy" }),
  );
  assert.deepEqual(selected, [{ kind: "object", objectId: "policy" }]);
  fireEvent.change(screen.getByLabelText("Role"), {
    target: { value: "admin" },
  });
  assert.ok(screen.getByText(/This role is a superuser/));
  assert.ok(screen.getByText(/can bypass it/));
  fireEvent.change(screen.getByLabelText("Privilege"), {
    target: { value: "UPDATE" },
  });
  assert.ok(screen.getByText(/No matching ACL grants/));
  fireEvent.change(screen.getByLabelText("Object"), { target: { value: "" } });
  assert.ok(screen.queryByText(/Connected-user privilege check/) === null);
  view.rerender(
    createElement(AccessAnalysisView, {
      graph: {
        ...graph,
        provider: {
          ...graph.provider,
          capabilities: { ...graph.provider.capabilities, permissions: false },
        },
      },
      onSelect: () => {},
    }),
  );
  assert.ok(
    screen.getByText("Access analysis is not supported by this adapter."),
  );
});

test("access analysis distinguishes denied and unevaluated checks with no row security", () => {
  const graph = richGraph();
  const object = graph.access.objects[0];
  assert.ok(object);
  object.rowSecurityEnabled = false;
  graph.access.grants = [
    {
      id: "public",
      objectId: object.id,
      granteeId: null,
      grantorId: "reader",
      privilege: "SELECT",
      grantable: false,
      source: "default ACL",
    },
  ];
  graph.access.effectivePrivileges = [{ objectId: object.id, privileges: [] }];
  const view = render(
    createElement(AccessAnalysisView, { graph, onSelect: () => {} }),
  );
  assert.ok(screen.getByText("No"));
  assert.ok(
    screen.getByText("No enabled row security found for this relation."),
  );
  assert.ok(screen.getByText(/ACL grant option: No/));
  graph.access.effectivePrivilegesAuthoritative = false;
  graph.access.effectivePrivileges = [];
  view.rerender(
    createElement(AccessAnalysisView, {
      graph: { ...graph },
      onSelect: () => {},
    }),
  );
  assert.ok(screen.getByText("Not evaluated for this account by this adapter"));
});

test("access analysis handles empty catalogs, non-table defaults and restrictive policies", () => {
  const empty = render(
    createElement(AccessAnalysisView, { graph: fixture, onSelect: () => {} }),
  );
  assert.ok(screen.queryByText(/Connected-user privilege check/) === null);
  empty.unmount();
  const graph = richGraph();
  const object = graph.access.objects[0];
  assert.ok(object);
  object.kind = "schema";
  object.tableId = null;
  const schema = render(
    createElement(AccessAnalysisView, { graph, onSelect: () => {} }),
  );
  assert.equal(
    screen.getByLabelText<HTMLSelectElement>("Object").value,
    "object",
  );
  assert.ok(
    screen.getByText("No enabled row security found for this relation."),
  );
  schema.unmount();
  const table = richGraph();
  const policy = table.objects[0]?.policy;
  assert.ok(policy);
  policy.permissive = false;
  render(
    createElement(AccessAnalysisView, { graph: table, onSelect: () => {} }),
  );
  assert.ok(screen.getByText(/SELECT · Restrictive/));
});

test("direct dependency links navigate to their declared entity", () => {
  const graph = richGraph();
  const selected: Selection[] = [];
  const dependency = graph.dependencies[0];
  assert.ok(dependency);
  const view = render(
    createElement(DependencyItems, {
      graph,
      entityId: dependency.source,
      onSelect: (value) => selected.push(value),
    }),
  );
  const button = view.container.querySelector("button");
  assert.ok(button);
  fireEvent.click(button);
  assert.equal(selected.length, 1);
  assert.notEqual(selected[0]?.kind, "database");
});
