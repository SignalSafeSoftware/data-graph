import { MysqlPermissionAnalysis } from "./MysqlPermissionAnalysis.js";
import { useState } from "react";
import type { DatabaseGraph } from "../shared/contracts/graph.js";
import type { Selection } from "./selection.js";
import { explainAccess } from "./accessAnalysis.js";
import { roleName } from "./access.js";
export function AccessAnalysisView({
  graph,
  onSelect,
  selection = { kind: "database" },
}: Readonly<{
  graph: DatabaseGraph;
  selection?: Selection;
  onSelect: (selection: Selection) => void;
}>) {
  const [roleId, setRoleId] = useState(graph.access.effectiveRoleId),
    [objectId, setObjectId] = useState(
      graph.access.objects.find((object) => object.kind === "table")?.id ??
        graph.access.objects[0]?.id ??
        "",
    ),
    [privilege, setPrivilege] = useState("SELECT");
  if (!graph.provider.capabilities.permissions)
    return <p>Access analysis is not supported by this adapter.</p>;
  if (graph.connection.adapter === "mysql")
    return (
      <MysqlPermissionAnalysis
        graph={graph}
        onSelect={onSelect}
        selection={selection}
      />
    );
  const result = explainAccess(graph, roleId, objectId, privilege);
  return (
    <section aria-label="Access analysis">
      <h3>Why does this role have access?</h3>
      {graph.access.notes?.map((note) => (
        <p key={note} className="small text-body-secondary">
          {note}
        </p>
      ))}
      <div className="tool-form">
        <label>
          <span>Role</span>
          <select
            className="form-select form-select-sm"
            value={roleId}
            onChange={(event) => setRoleId(event.target.value)}
          >
            {graph.access.roles.map((role) => (
              <option value={role.id} key={role.id}>
                {role.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Object</span>
          <select
            className="form-select form-select-sm"
            value={objectId}
            onChange={(event) => setObjectId(event.target.value)}
          >
            {graph.access.objects.map((object) => (
              <option value={object.id} key={object.id}>
                {object.kind}: {object.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Privilege</span>
          <select
            className="form-select form-select-sm"
            value={privilege}
            onChange={(event) => setPrivilege(event.target.value)}
          >
            {[
              "SELECT",
              "INSERT",
              "UPDATE",
              "DELETE",
              "REFERENCES",
              "TRIGGER",
              "TRUNCATE",
              "USAGE",
              "CREATE",
              "CONNECT",
              "TEMPORARY",
            ].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
      </div>
      {result && (
        <>
          <p className="mt-3">
            <strong>Connected-user privilege check:</strong>{" "}
            {effectiveAccessText(result.effective)}
          </p>
          {result.superuser && (
            <p>This role is a superuser; object grants do not limit it.</p>
          )}
          {result.owns && (
            <p>
              This role owns or inherits ownership of the object. Ownership
              permits management but is not an implicit SELECT grant after
              revocation.
            </p>
          )}
          <h4>Grant paths</h4>
          {!result.reasons.length ? (
            <p>
              No matching ACL grants. This does not prove that access is denied;
              built-in roles and superuser privileges can confer additional
              access.
            </p>
          ) : (
            <ul className="list-group">
              {result.reasons.map((reason) => (
                <li className="list-group-item" key={reason.grant.id}>
                  <strong>{reason.kind}</strong>
                  <span className="d-block">
                    {reason.path.join(" → ") || roleName(graph, roleId)}
                  </span>
                  <small>
                    {reason.grant.privilege} · {reason.grant.source} · ACL grant
                    option: {reason.grant.grantable ? "Yes" : "No"}
                  </small>
                </li>
              ))}
            </ul>
          )}
          {graph.connection.adapter === "postgresql" && (
            <>
              <h4 className="mt-3">Row security</h4>
              <p>{rowSecurityText(result)}</p>
              {result.policies.map((policy) => (
                <div className="tool-list-row" key={policy.id}>
                  <button
                    className="btn btn-link btn-sm"
                    onClick={() =>
                      onSelect({ kind: "object", objectId: policy.id })
                    }
                  >
                    {policy.identity}
                  </button>
                  <span>
                    {policy.policy?.command} ·{" "}
                    {policy.policy?.permissive ? "Permissive" : "Restrictive"}
                  </span>
                </div>
              ))}
            </>
          )}
          <p className="small text-body-secondary">
            No SET ROLE or data query is executed. Schema USAGE, view security
            and other engine rules can still prevent an operation even when its
            privilege check succeeds.
          </p>
        </>
      )}
    </section>
  );
}

function effectiveAccessText(effective: boolean | null) {
  if (effective === null)
    return "Not evaluated for this account by this adapter";
  return effective ? "Yes" : "No";
}
function rowSecurityText(
  result: NonNullable<ReturnType<typeof explainAccess>>,
) {
  if (!result.rowSecurity)
    return "No enabled row security found for this relation.";
  if (result.rowSecurityBypassed)
    return "Row security is enabled, but this role can bypass it.";
  return "Row security is enabled and may restrict rows. Permissive policies combine with OR; restrictive policies combine with AND. Missing applicable policies can deny row access.";
}
