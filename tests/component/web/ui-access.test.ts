import "../../support/dom.js";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createElement as h } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Selection } from "../../../web/selection.js";
import type { DatabaseGraph } from "../../../shared/contracts/graph.js";
import {
  AccessProperties,
  ObjectPermissions,
} from "../../../web/AccessProperties.js";
import { AccessAnalysisView } from "../../../web/AccessAnalysisView.js";
import {
  MysqlPermissionAnalysis,
  MysqlPermissionResultView,
} from "../../../web/MysqlPermissionAnalysis.js";
import { InspectorFrame } from "../../../web/InspectorFrame.js";
import { richGraph } from "../../support/ui-fixtures.js";

afterEach(cleanup);
function mysqlGraph(): DatabaseGraph {
  const graph = richGraph();
  graph.connection.adapter = "mysql";
  graph.access.mysqlAnalysis = {
    engine: "mysql",
    grantsComplete: true,
    membershipsComplete: true,
    defaultsComplete: true,
    defaults: [{ memberId: "reader", roleId: "readers" }],
    activateAllOnLogin: false,
    mandatoryRoleIds: [],
    restrictionsComplete: true,
    restrictions: [],
  };
  return graph;
}

test("access inspectors navigate both directions of membership and applicable grant paths", () => {
  const graph = richGraph();
  const selected: Selection[] = [];
  const props = {
    graph,
    onSelect: (selection: Selection) => selected.push(selection),
  };
  const view = render(
    h(AccessProperties, {
      ...props,
      selection: { kind: "role", roleId: "reader" },
    }),
  );
  assert.equal(
    screen.getByLabelText<HTMLInputElement>("Connection limit").value,
    "Unlimited",
  );
  fireEvent.click(screen.getByRole("button", { name: "Memberships" }));
  fireEvent.click(screen.getByRole("button", { name: "readers" }));
  fireEvent.click(screen.getByRole("button", { name: "Applicable grants" }));
  fireEvent.click(screen.getByRole("button", { name: "accounts" }));
  view.rerender(
    h(AccessProperties, {
      ...props,
      selection: { kind: "role", roleId: "readers" },
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Memberships" }));
  fireEvent.click(screen.getByRole("button", { name: "reader" }));
  assert.deepEqual(selected, [
    { kind: "role", roleId: "readers" },
    { kind: "permission", objectId: "object" },
    { kind: "role", roleId: "reader" },
  ]);
  view.rerender(
    h(AccessProperties, {
      ...props,
      selection: { kind: "role", roleId: "admin" },
    }),
  );
  assert.match(
    screen.getByText(/Superuser access can bypass/).textContent ?? "",
    /Superuser/,
  );
  const admin = graph.access.roles.find((role) => role.id === "admin");
  assert.ok(admin);
  admin.connectionLimit = null;
  view.rerender(
    h(AccessProperties, {
      ...props,
      selection: { kind: "role", roleId: "admin" },
    }),
  );
  assert.equal(
    screen.getByLabelText<HTMLInputElement>("Connection limit").value,
    "—",
  );
});

test("object permission inspectors expose grant recipients and distinguish unreported and empty effective privileges", () => {
  const graph = richGraph();
  const grant = graph.access.grants[0];
  assert.ok(grant);
  graph.access.grants.push({
    ...grant,
    id: "public",
    granteeId: null,
    grantorId: "unreported",
    grantable: false,
  });
  const selected: Selection[] = [];
  const props = {
    graph,
    selection: { kind: "permission" as const, objectId: "object" },
    onSelect: (selection: Selection) => selected.push(selection),
  };
  const view = render(h(AccessProperties, props));
  assert.equal(screen.getByLabelText<HTMLInputElement>("Owner").value, "admin");
  fireEvent.click(screen.getByRole("button", { name: "Permissions" }));
  fireEvent.click(
    screen.getAllByRole("button", { name: "accounts" })[0] ??
      assert.fail("missing permission"),
  );
  fireEvent.click(screen.getByRole("button", { name: "readers" }));
  assert.deepEqual(selected, [
    { kind: "permission", objectId: "object" },
    { kind: "role", roleId: "readers" },
  ]);
  assert.ok(screen.getByText(/Granted by Not reported/));
  graph.access.effectivePrivileges = [{ objectId: "object", privileges: [] }];
  view.rerender(h(AccessProperties, props));
  fireEvent.click(screen.getByRole("button", { name: "Effective privileges" }));
  assert.ok(screen.getByText("No privileges."));
  graph.access.effectivePrivileges = [];
  graph.access.effectivePrivilegesAuthoritative = false;
  view.rerender(h(AccessProperties, props));
  assert.ok(screen.getByText(/Not evaluated by this adapter/));
  view.rerender(
    h(AccessProperties, {
      ...props,
      selection: { kind: "permission", objectId: "missing" },
    }),
  );
  assert.equal(screen.getByLabelText<HTMLInputElement>("Users").value, "2");
});

test("MySQL access inspection evaluates metadata and reports current-session scope", () => {
  const graph = mysqlGraph();
  const view = render(
    h(AccessProperties, {
      graph,
      selection: { kind: "role", roleId: "readers" },
      onSelect: () => {},
    }),
  );
  assert.equal(
    screen.getByLabelText<HTMLInputElement>("Role account").value,
    "Yes",
  );
  assert.equal(
    screen.getByLabelText<HTMLInputElement>("Enabled in this session").value,
    "Yes",
  );
  view.rerender(
    h(AccessProperties, {
      graph,
      selection: { kind: "permission", objectId: "object" },
      onSelect: () => {},
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Effective privileges" }));
  assert.ok(screen.getByText(/Current session · metadata-derived/));
  graph.access.grants = [];
  view.rerender(
    h(AccessProperties, {
      graph,
      selection: { kind: "permissions" },
      onSelect: () => {},
    }),
  );
  graph.access.objects = [];
  graph.access.roles = [];
  view.rerender(
    h(AccessProperties, {
      graph,
      selection: { kind: "permissions" },
      onSelect: () => {},
    }),
  );
  assert.ok(screen.getByText(/Select an object to inspect/));
});

test("MySQL analysis supports account, object, privilege and hypothetical role contexts without changing the session", () => {
  const graph = mysqlGraph();
  const selected: Selection[] = [];
  const view = render(
    h(AccessAnalysisView, {
      graph,
      onSelect: (selection) => selected.push(selection),
    }),
  );
  assert.ok(screen.getByText("Allowed by metadata"));
  fireEvent.change(screen.getByRole("combobox", { name: "Role context" }), {
    target: { value: "selected" },
  });
  const root = screen.getByRole<HTMLInputElement>("checkbox", {
    name: "readers",
  });
  fireEvent.click(root);
  assert.equal(root.checked, true);
  fireEvent.click(root);
  assert.equal(root.checked, false);
  fireEvent.change(screen.getByRole("combobox", { name: "Privilege" }), {
    target: { value: "UPDATE" },
  });
  fireEvent.change(screen.getByRole("combobox", { name: "Account or role" }), {
    target: { value: "admin" },
  });
  assert.equal(
    screen.getByRole<HTMLSelectElement>("combobox", { name: "Role context" })
      .value,
    "defaults",
  );
  fireEvent.change(screen.getByRole("combobox", { name: "Account or role" }), {
    target: { value: "reader" },
  });
  assert.equal(
    screen.getByRole<HTMLSelectElement>("combobox", { name: "Role context" })
      .value,
    "session",
  );
  fireEvent.change(screen.getByRole("combobox", { name: "Object" }), {
    target: { value: "missing" },
  });
  assert.ok(screen.getByText("Unknown — incomplete metadata"));
  view.unmount();
  const metadata = graph.access.mysqlAnalysis;
  assert.ok(metadata);
  metadata.engine = "mariadb";
  render(
    h(MysqlPermissionAnalysis, {
      graph,
      selection: { kind: "role", roleId: "reader" },
      onSelect: () => {},
    }),
  );
  fireEvent.change(screen.getByRole("combobox", { name: "Role context" }), {
    target: { value: "selected" },
  });
  assert.match(screen.getByRole("group").textContent ?? "", /choose one/);
  fireEvent.click(screen.getByRole("checkbox", { name: "readers" }));
  assert.equal(
    screen.getByRole<HTMLInputElement>("checkbox", { name: "readers" }).checked,
    true,
  );
});

test("MySQL result paths keep scope and role navigation accessible for direct, inactive and PUBLIC grants", () => {
  const graph = mysqlGraph();
  const grant = graph.access.grants[0];
  assert.ok(grant);
  const selected: Selection[] = [];
  render(
    h(MysqlPermissionResultView, {
      graph,
      onSelect: (selection) => selected.push(selection),
      result: {
        status: "unknown",
        context: "Hypothetical",
        activeRoleIds: [],
        notes: ["Incomplete metadata"],
        reasons: [
          {
            grant,
            path: ["reader", "readers"],
            scope: "Table accounts",
            state: "inactive",
            detail: "Inherited grant",
          },
          {
            grant: { ...grant, id: "public", grantable: false },
            path: [],
            scope: "Global",
            state: "active",
            detail: "Public grant",
          },
        ],
      },
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "reader" }));
  fireEvent.click(screen.getByRole("button", { name: "readers" }));
  fireEvent.click(screen.getByRole("button", { name: "Table accounts" }));
  assert.deepEqual(selected, [
    { kind: "role", roleId: "reader" },
    { kind: "role", roleId: "readers" },
    { kind: "permission", objectId: "object" },
  ]);
  assert.ok(screen.getByText("PUBLIC"));
  assert.ok(screen.getByText(/Available if its root role is activated/));
});

test("MySQL analysis preserves selected-object context, adapts privilege options and explains empty root-role metadata", () => {
  const graph = mysqlGraph();
  const object = graph.access.objects[0];
  assert.ok(object);
  graph.access.objects.push({
    ...object,
    id: "column",
    kind: "column",
    column: "id",
    name: "accounts.id",
  });
  const view = render(
    h(MysqlPermissionAnalysis, {
      graph,
      selection: { kind: "permission", objectId: "object" },
      onSelect: () => {},
    }),
  );
  fireEvent.change(screen.getByRole("combobox", { name: "Privilege" }), {
    target: { value: "LOCK TABLES" },
  });
  fireEvent.change(screen.getByRole("combobox", { name: "Object" }), {
    target: { value: "column" },
  });
  assert.equal(
    screen.getByRole<HTMLSelectElement>("combobox", { name: "Privilege" })
      .value,
    "SELECT",
  );
  view.unmount();
  const fallback = mysqlGraph();
  fallback.access.objects = [{ ...object, kind: "database" }];
  fallback.access.memberships = [];
  delete fallback.access.mysqlAnalysis;
  const noMetadata = render(
    h(MysqlPermissionAnalysis, { graph: fallback, onSelect: () => {} }),
  );
  assert.equal(
    screen.getByRole<HTMLSelectElement>("combobox", { name: "Object" }).value,
    "object",
  );
  fireEvent.change(screen.getByRole("combobox", { name: "Role context" }), {
    target: { value: "selected" },
  });
  assert.ok(screen.getByText("No directly granted root roles are visible."));
  noMetadata.unmount();
  fallback.access.objects = [];
  render(h(MysqlPermissionAnalysis, { graph: fallback, onSelect: () => {} }));
  assert.equal(
    screen.getByRole<HTMLSelectElement>("combobox", { name: "Object" }).value,
    "",
  );
});

test("access inspector tolerates absent effective privileges and unreported membership grantors", () => {
  const graph = richGraph();
  const membership = graph.access.memberships[0];
  assert.ok(membership);
  membership.grantorId = "unreported";
  membership.adminOption = false;
  graph.access.grants = [];
  graph.access.effectivePrivileges = [];
  const view = render(
    h(AccessProperties, {
      graph,
      selection: { kind: "role", roleId: "reader" },
      onSelect: () => {},
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Memberships" }));
  assert.ok(screen.getByText(/Granted by Not reported · Admin option: No/));
  view.rerender(
    h(AccessProperties, {
      graph,
      selection: { kind: "permissions" },
      onSelect: () => {},
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Effective privileges" }));
  assert.ok(screen.getAllByText("No items.").length > 0);
});

test("MySQL non-session roles default to their login context and unavailable connected-user metadata remains explicit", () => {
  const graph = mysqlGraph();
  const grant = graph.access.grants[0];
  assert.ok(grant);
  grant.grantable = false;
  const view = render(
    h(AccessProperties, {
      graph,
      selection: { kind: "role", roleId: "reader" },
      onSelect: () => {},
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Applicable grants" }));
  assert.ok(screen.getByText(/ACL grant option: No/));
  graph.access.effectiveRoleId = "missing";
  view.rerender(
    h(AccessProperties, {
      graph,
      selection: { kind: "role", roleId: "reader" },
      onSelect: () => {},
    }),
  );
  assert.equal(
    screen.getByLabelText<HTMLInputElement>("Enabled in this session").value,
    "No",
  );
  view.unmount();
  render(
    h(MysqlPermissionAnalysis, {
      graph: mysqlGraph(),
      selection: { kind: "role", roleId: "admin" },
      onSelect: () => {},
    }),
  );
  assert.equal(
    screen.getByRole<HTMLSelectElement>("combobox", { name: "Role context" })
      .value,
    "defaults",
  );
});

test("object permission sections tolerate a previously selected object removed by refresh", () => {
  const graph = mysqlGraph();
  render(
    h(InspectorFrame, {
      identity: "stale",
      children: h(ObjectPermissions, {
        graph,
        objectIds: ["removed"],
        onSelect: () => assert.fail("missing permissions cannot navigate"),
      }),
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Effective privileges" }));
  assert.equal(screen.queryByText(/Current session · metadata-derived/), null);
  assert.ok(screen.getByText(/Global and database grants/));
});
