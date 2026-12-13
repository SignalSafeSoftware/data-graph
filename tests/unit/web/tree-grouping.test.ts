import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { catalogObjectKinds } from "../../../shared/contracts/catalog.js";
import { DatabaseTree } from "../../../web/DatabaseTree.js";
import { namedGroups, tableGroups } from "../../../web/grouping.js";
import { fixture, table } from "../../support/fixtures.js";
import type { Selection } from "../../../web/selection.js";
const grouping = {
  enabled: true,
  rules: [
    { prefix: "content_", label: "Content" },
    { prefix: "content_special_", label: "Special" },
  ],
};
test("every catalog object kind uses prefix folders, shortened identities and owning table groups", () => {
  for (const kind of catalogObjectKinds) {
    const graph = {
      ...fixture,
      tables: [table("owner", "content_course")],
      objects: [
        {
          id: "named",
          kind,
          schema: "public",
          name: "content_special_item",
          identity: "content_special_item(integer)",
          tableId: null,
          definition: null,
          attributes: [],
          policy: null,
        },
        {
          id: "owned",
          kind,
          schema: "public",
          name: "audit",
          identity: "audit",
          tableId: "owner",
          definition: null,
          attributes: [],
          policy: null,
        },
      ],
    };
    const render = (
      enabled: boolean,
      query = "",
      closedSections: string[] = [],
    ) =>
      renderToStaticMarkup(
        createElement(DatabaseTree, {
          graph,
          grouping: { ...grouping, enabled },
          hiddenGroups: new Set<string>(),
          onToggleGroup: () => {},
          schema: "",
          selection: { kind: "database" },
          onSelect: () => {},
          initialState: {
            query,
            closedSections,
            expanded: ["objects:" + kind],
            searchCollapsed: [],
            type: kind,
          },
        }),
      );
    const markup = render(true);
    assert.match(markup, />Special</);
    assert.match(markup, />Content</);
    assert.match(markup, />item\(integer\)</);
    assert.match(markup, />audit</);
    assert.match(markup, /aria-level="3"/);
    assert.match(render(false), />content_special_item\(integer\)</);
    assert.match(render(true, "content_special_item"), />item\(integer\)</);
    assert.doesNotMatch(
      render(true, "", ["objects:" + kind + ":group:prefix:content_"]),
      />audit</,
    );
  }
});
test("shared grouping preserves longest prefix, unmatched items and disabled grouping", () => {
  const items = ["content_one", "content_special_two", "unmatched"];
  assert.deepEqual(
    namedGroups(items, grouping, (name) => name, "Roles").map((group) => [
      group.label,
      group.items,
    ]),
    [
      ["Content", ["content_one"]],
      ["Special", ["content_special_two"]],
      ["Other roles", ["unmatched"]],
    ],
  );
  assert.deepEqual(
    namedGroups(
      items,
      { ...grouping, enabled: false },
      (name) => name,
      "Roles",
    )[0]?.items,
    items,
  );
});
test("users, roles and permission targets use the same prefix folders", () => {
  const role = {
    id: "role",
    name: "content_reader",
    canLogin: true,
    usableRoleIds: [],
    inherit: true,
    superuser: false,
    createDatabase: false,
    createRole: false,
    replication: false,
    bypassRowSecurity: false,
    connectionLimit: -1,
  };
  const graph = {
    ...fixture,
    tables: [table("owner", "content_course")],
    access: {
      ...fixture.access,
      roles: [role, { ...role, id: "group", canLogin: false }],
      objects: [
        {
          id: "grant",
          kind: "table" as const,
          name: "content_course",
          schema: "public",
          tableId: "owner",
          column: null,
          ownerRoleId: "role",
          rowSecurityEnabled: false,
          rowSecurityForced: false,
        },
      ],
    },
  };
  for (const type of ["users", "roles", "permissions"]) {
    const render = (
      selection: Selection,
      query = "",
      closedSections: string[] = [],
      searchCollapsed: string[] = [],
    ) =>
      renderToStaticMarkup(
        createElement(DatabaseTree, {
          graph,
          grouping,
          hiddenGroups: new Set<string>(),
          onToggleGroup: () => {},
          schema: "",
          selection,
          onSelect: () => {},
          initialState: {
            query,
            type,
            closedSections,
            expanded: [],
            searchCollapsed,
          },
        }),
      );
    const markup = render({ kind: "database" });
    const item = type === "permissions" ? />course</ : />reader</;
    assert.match(markup, />Content</);
    assert.match(markup, /aria-level="3"/);
    assert.match(markup, item);
    const selected: Selection =
      type === "permissions"
        ? { kind: "permission", objectId: "grant" }
        : { kind: "role", roleId: type === "users" ? "role" : "group" };
    const folder = type + ":group:prefix:content_";
    // Normal navigation reveals the selected descendant, even in a saved closed folder.
    assert.match(render(selected, "", [type, folder]), item);
    // Clearing that selection allows the saved section/folder collapse to take effect.
    assert.doesNotMatch(render({ kind: "database" }, "", [type]), item);
    assert.doesNotMatch(render({ kind: "database" }, "", [folder]), item);
    // Search disclosure is independent of the selected descendant and normal closed state.
    assert.doesNotMatch(render(selected, "content", [], [type]), item);
    assert.doesNotMatch(render(selected, "content", [], [folder]), item);
    assert.match(render(selected, "content", [type, folder]), item);
  }
});

test("tree folders expand independently of canvas group visibility", () => {
  const graph = { ...fixture, tables: [table("course", "content_course")] };
  const group = tableGroups(graph.tables, grouping)[0];
  assert.ok(group);
  const render = (hidden: boolean, closed: boolean) =>
    renderToStaticMarkup(
      createElement(DatabaseTree, {
        graph,
        grouping,
        hiddenGroups: new Set(hidden ? [group.key] : []),
        onToggleGroup: () => {},
        schema: "",
        selection: { kind: "database" },
        onSelect: () => {},
        initialState: {
          query: "",
          closedSections: closed ? ["database:group:" + group.key] : [],
          expanded: [],
          searchCollapsed: [],
          type: "table",
        },
      }),
    );
  assert.match(render(true, false), /data-table-name="content_course"/);
  assert.match(render(true, false), /aria-label="Show Content group"/);
  assert.doesNotMatch(render(false, true), /data-table-name="content_course"/);
  assert.match(render(false, true), /aria-label="Hide Content group"/);
});
