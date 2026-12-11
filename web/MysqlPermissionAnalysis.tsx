import { useState } from "react";
import type { DatabaseGraph } from "../shared/contracts.js";
import {
  analyzeMysqlPermission,
  MYSQL_OBJECT_PRIVILEGES,
  mysqlPrivilegesForObject,
} from "../shared/mysqlPermissionAnalysis.js";
import type {
  MysqlRoleMode,
  MysqlPermissionResult,
} from "../shared/mysqlPermissionAnalysis.js";
import type { Selection } from "./selection.js";
import { roleName } from "./access.js";
export const MYSQL_ACCESS_STATUS = {
  allowed: "Allowed by metadata",
  "not-granted": "Not granted in this context",
  unknown: "Unknown — incomplete metadata",
} as const;
export function MysqlPermissionResultView({
  graph,
  result,
  onSelect,
}: Readonly<{
  graph: DatabaseGraph;
  result: MysqlPermissionResult;
  onSelect: (selection: Selection) => void;
}>) {
  return (
    <>
      <output className="d-block mb-3">
        <strong>{MYSQL_ACCESS_STATUS[result.status]}</strong>
        <br />
        {result.context}
      </output>
      <h4>Grant paths</h4>
      {!result.reasons.length ? (
        <p>No matching grant paths in the visible metadata.</p>
      ) : (
        <ul className="list-group mb-3">
          {result.reasons.map((reason) => (
            <li key={reason.grant.id} className="list-group-item">
              <strong>{reason.detail}</strong>
              <div>
                {reason.path.length
                  ? reason.path.map((id, index) => (
                      <span key={id}>
                        {index > 0 ? " → " : ""}
                        <button
                          className="btn btn-link btn-sm p-0"
                          onClick={() => onSelect({ kind: "role", roleId: id })}
                        >
                          {roleName(graph, id)}
                        </button>
                      </span>
                    ))
                  : "PUBLIC"}
              </div>
              <button
                className="btn btn-link btn-sm p-0 text-start"
                onClick={() =>
                  onSelect({
                    kind: "permission",
                    objectId: reason.grant.objectId,
                  })
                }
              >
                {reason.scope}
              </button>
              <div>
                {reason.grant.privilege} · {reason.state} · Grant option:{" "}
                {reason.grant.grantable ? "Yes" : "No"}
                {reason.state === "inactive"
                  ? " · Available if its root role is activated"
                  : ""}
              </div>
            </li>
          ))}
        </ul>
      )}
      {result.notes.map((note) => (
        <p key={note} className="small text-body-secondary">
          {note}
        </p>
      ))}
    </>
  );
}
export function MysqlPermissionAnalysis({
  graph,
  onSelect,
  selection,
}: Readonly<{
  graph: DatabaseGraph;
  selection?: Selection;
  onSelect: (selection: Selection) => void;
}>) {
  const access = graph.access;
  const initialRoleId =
    selection?.kind === "role" ? selection.roleId : access.effectiveRoleId;
  const [roleId, setRoleId] = useState(initialRoleId),
    [objectId, setObjectId] = useState(
      selection?.kind === "permission"
        ? selection.objectId
        : (access.objects.find((object) => object.kind === "table")?.id ??
            access.objects[0]?.id ??
            ""),
    ),
    [privilege, setPrivilege] = useState("SELECT"),
    [mode, setMode] = useState<MysqlRoleMode>(
      initialRoleId === access.effectiveRoleId ? "session" : "defaults",
    ),
    [selected, setSelected] = useState<string[]>([]);
  const metadata = access.mysqlAnalysis;
  const directIds = new Set([
    ...access.memberships
      .filter((edge) => edge.memberId === roleId)
      .map((edge) => edge.roleId),
    ...(metadata?.mandatoryRoleIds ?? []),
  ]);
  const object = access.objects.find((item) => item.id === objectId);
  const privileges: readonly string[] = object
    ? mysqlPrivilegesForObject(object)
    : [...MYSQL_OBJECT_PRIVILEGES];
  const chosenPrivilege = privileges.includes(privilege)
    ? privilege
    : (privileges[0] ?? "SELECT");
  const result = analyzeMysqlPermission(
    access,
    roleId,
    objectId,
    chosenPrivilege,
    mode,
    selected,
  );
  return (
    <section aria-label="Access analysis">
      <h3>Why does this account have access?</h3>
      <p className="small text-body-secondary">
        Read-only metadata analysis. Choose the current connected session, login
        defaults, or a hypothetical role context. No SET ROLE or data query is
        executed.
      </p>
      <div className="tool-form">
        <label>
          <span>Account or role</span>
          <select
            className="form-select form-select-sm"
            value={roleId}
            onChange={(event) => {
              setRoleId(event.target.value);
              setMode(
                event.target.value === access.effectiveRoleId
                  ? "session"
                  : "defaults",
              );
              setSelected([]);
            }}
          >
            {access.roles.map((role) => (
              <option key={role.id} value={role.id}>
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
            {access.objects.map((object) => (
              <option key={object.id} value={object.id}>
                {object.kind}: {object.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Privilege</span>
          <select
            className="form-select form-select-sm"
            value={chosenPrivilege}
            onChange={(event) => setPrivilege(event.target.value)}
          >
            {privileges.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Role context</span>
          <select
            className="form-select form-select-sm"
            value={mode}
            onChange={(event) => {
              const value = event.target.value;
              if (
                value === "session" ||
                value === "defaults" ||
                value === "none" ||
                value === "selected"
              )
                setMode(value);
            }}
          >
            {roleId === access.effectiveRoleId && (
              <option value="session">Current connected session</option>
            )}
            <option value="defaults">Login defaults / role contents</option>
            <option value="none">No roles — direct grants only</option>
            <option value="selected">Hypothetical selected roles</option>
          </select>
        </label>
        {mode === "selected" && (
          <fieldset>
            <legend className="fs-6">
              Root roles{" "}
              {metadata?.engine === "mariadb"
                ? "(choose one)"
                : "(choose any combination)"}
            </legend>
            {access.roles
              .filter((role) => directIds.has(role.id))
              .map((role) => (
                <label className="form-check" key={role.id}>
                  <input
                    className="form-check-input"
                    type="checkbox"
                    checked={selected.includes(role.id)}
                    onChange={(event) =>
                      setSelected((current) =>
                        selectedRootRoles(
                          current,
                          role.id,
                          event.target.checked,
                          metadata?.engine === "mariadb",
                        ),
                      )
                    }
                  />
                  {role.name}
                </label>
              ))}
            {!directIds.size && (
              <p>No directly granted root roles are visible.</p>
            )}
          </fieldset>
        )}
      </div>
      <div className="mt-3">
        <MysqlPermissionResultView
          graph={graph}
          result={result}
          onSelect={onSelect}
        />
      </div>
    </section>
  );
}

function selectedRootRoles(
  current: string[],
  id: string,
  checked: boolean,
  single: boolean,
) {
  if (!checked) return current.filter((value) => value !== id);
  return single ? [id] : [...current, id];
}
