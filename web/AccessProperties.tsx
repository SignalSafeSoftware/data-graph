import {
  analyzeMysqlPermission,
  mysqlPrivilegesForObject,
} from "../shared/mysqlPermissionAnalysis.js";
import { MYSQL_ACCESS_STATUS } from "./MysqlPermissionAnalysis.js";
import { InspectorFrame } from "./InspectorFrame.js";
import { InspectorAccordionItem } from "./InspectorAccordionItem.js";
import type { DatabaseGraph } from "../shared/contracts.js";
import type { Selection } from "./selection.js";
import { Property } from "./Property.js";
import {
  applicableGrants,
  roleName,
  isDatabaseRole,
  isDatabaseUser,
} from "./access.js";

interface Props {
  graph: DatabaseGraph;
  selection: Selection;
  onSelect: (selection: Selection) => void;
}
export function AccessProperties({ graph, selection, onSelect }: Props) {
  const postgres = graph.connection.adapter === "postgresql";
  const role =
    selection.kind === "role"
      ? graph.access.roles.find((item) => item.id === selection.roleId)
      : undefined;
  const object =
    selection.kind === "permission"
      ? graph.access.objects.find((item) => item.id === selection.objectId)
      : undefined;
  const memberships = role
    ? graph.access.memberships.filter(
        (item) => item.memberId === role.id || item.roleId === role.id,
      )
    : [];
  const grants = role ? applicableGrants(graph, role.id) : [];
  return (
    <InspectorFrame identity={role?.id ?? object?.id ?? "permissions"}>
      <InspectorAccordionItem
        eventKey="properties"
        title={
          role
            ? isDatabaseUser(role)
              ? "User properties"
              : "Role properties"
            : "Permission properties"
        }
      >
        {role ? (
          <>
            <Property label="Name" value={role.name} />
            <Property label="Can log in" value={role.canLogin} />
            {postgres ? (
              <>
                <Property
                  label="Role inheritance attribute"
                  value={role.inherit}
                />
                <Property label="Superuser" value={role.superuser} />
                <Property
                  label="Create databases"
                  value={role.createDatabase}
                />
                <Property label="Create roles" value={role.createRole} />
                <Property label="Replication" value={role.replication} />
                <Property
                  label="Bypass row security"
                  value={role.bypassRowSecurity}
                />
                <Property
                  label="Connection limit"
                  value={
                    role.connectionLimit !== null && role.connectionLimit < 0
                      ? "Unlimited"
                      : role.connectionLimit
                  }
                />
              </>
            ) : (
              <>
                <Property label="Role account" value={isDatabaseRole(role)} />
                <Property label="Account locked" value={role.accountLocked} />
                <Property
                  label="Enabled in this session"
                  value={
                    graph.access.roles
                      .find((item) => item.id === graph.access.effectiveRoleId)
                      ?.usableRoleIds.includes(role.id) ?? false
                  }
                />
              </>
            )}
            <p className="small text-body-secondary">
              Roles and memberships belong to the database server. Object
              permissions below cover this database’s visible catalog.
            </p>
            {role.superuser && (
              <p className="small text-body-secondary">
                Superuser access can bypass object grants and row security.
              </p>
            )}
          </>
        ) : object ? (
          <>
            <Property label="Name" value={object.name} />
            <Property label="Kind" value={object.kind} />
            <Property label="Schema" value={object.schema} />
            {object.ownerRoleId && (
              <Property
                label="Owner"
                value={roleName(graph, object.ownerRoleId)}
              />
            )}
            {object.rowSecurityEnabled !== null && (
              <>
                <Property
                  label="Row security enabled"
                  value={object.rowSecurityEnabled}
                />
                <Property
                  label="Row security forced"
                  value={object.rowSecurityForced}
                />
              </>
            )}
          </>
        ) : (
          <>
            <Property
              label="Connected user"
              value={roleName(graph, graph.access.effectiveRoleId)}
            />
            <Property
              label="Users"
              value={graph.access.roles.filter(isDatabaseUser).length}
            />
            <Property
              label="Roles"
              value={graph.access.roles.filter(isDatabaseRole).length}
            />
            <Property label="Objects" value={graph.access.objects.length} />
          </>
        )}
      </InspectorAccordionItem>
      {role && graph.provider.capabilities.memberships && (
        <InspectorAccordionItem title="Memberships" fields={false}>
          <div className="relationship-list">
            {memberships.map((membership) => (
              <div
                className="relationship-item"
                key={`${membership.roleId}:${membership.memberId}:${membership.grantorId}`}
              >
                <span>
                  {membership.memberId === role.id ? "Member of" : "Member"}
                </span>
                <button
                  className="btn btn-link btn-sm p-0 text-start"
                  onClick={() =>
                    onSelect({
                      kind: "role",
                      roleId:
                        membership.memberId === role.id
                          ? membership.roleId
                          : membership.memberId,
                    })
                  }
                >
                  {roleName(
                    graph,
                    membership.memberId === role.id
                      ? membership.roleId
                      : membership.memberId,
                  )}
                </button>
                <small>
                  Granted by{" "}
                  {membership.grantorId === "unreported"
                    ? "Not reported"
                    : roleName(graph, membership.grantorId)}{" "}
                  · Admin option: {membership.adminOption ? "Yes" : "No"}
                </small>
              </div>
            ))}
            {!memberships.length && (
              <p className="m-0 text-body-secondary">No items.</p>
            )}
          </div>
        </InspectorAccordionItem>
      )}
      {role && graph.provider.capabilities.permissions && (
        <InspectorAccordionItem title="Applicable grants" fields={false}>
          <div className="relationship-list">
            {grants.map(({ grant, via }) => (
              <div className="relationship-item" key={grant.id}>
                <button
                  className="btn btn-link btn-sm p-0 text-start"
                  onClick={() =>
                    onSelect({ kind: "permission", objectId: grant.objectId })
                  }
                >
                  {
                    graph.access.objects.find(
                      (item) => item.id === grant.objectId,
                    )?.name
                  }
                </button>
                <strong>{grant.privilege}</strong>
                <small>
                  {via} · Granted to {roleName(graph, grant.granteeId)} ·{" "}
                  {grant.source} · ACL grant option:{" "}
                  {grant.grantable ? "Yes" : "No"}
                </small>
              </div>
            ))}
            {!grants.length && (
              <p className="m-0 text-body-secondary">No items.</p>
            )}
            <p className="small text-body-secondary">
              {postgres
                ? "ACL grants only. Memberships requiring SET ROLE are excluded from inherited grants. Superuser and built-in roles may confer additional access; row security can restrict it."
                : "Declared grants only. Inherited grants use roles enabled in this session for the connected account. Other accounts’ enabled roles are not assumed. Global or schema grants can also apply to this object."}
            </p>
          </div>
        </InspectorAccordionItem>
      )}
      {!role && (
        <ObjectPermissions
          graph={graph}
          objectIds={
            object ? [object.id] : graph.access.objects.map((item) => item.id)
          }
          onSelect={onSelect}
        />
      )}
      {!!graph.access.notes?.length && (
        <InspectorAccordionItem title="Inspection scope" fields={false}>
          {graph.access.notes.map((note) => (
            <p key={note} className="small text-body-secondary">
              {note}
            </p>
          ))}
        </InspectorAccordionItem>
      )}
    </InspectorFrame>
  );
}
export function ObjectPermissions({
  graph,
  objectIds,
  onSelect,
}: {
  graph: DatabaseGraph;
  objectIds: string[];
  onSelect: (selection: Selection) => void;
}) {
  const grants = graph.access.grants.filter((grant) =>
    objectIds.includes(grant.objectId),
  );
  const effective = graph.access.effectivePrivileges.filter((item) =>
    objectIds.includes(item.objectId),
  );
  return (
    <>
      <InspectorAccordionItem title="Permissions" fields={false}>
        <div className="relationship-list">
          {grants.map((grant) => (
            <div className="relationship-item" key={grant.id}>
              <button
                className="btn btn-link btn-sm p-0 text-start"
                onClick={() =>
                  onSelect({ kind: "permission", objectId: grant.objectId })
                }
              >
                {
                  graph.access.objects.find(
                    (item) => item.id === grant.objectId,
                  )?.name
                }
              </button>
              {grant.granteeId ? (
                <button
                  className="btn btn-link btn-sm p-0 text-start"
                  onClick={() => {
                    if (grant.granteeId)
                      onSelect({ kind: "role", roleId: grant.granteeId });
                  }}
                >
                  {roleName(graph, grant.granteeId)}
                </button>
              ) : (
                <strong>PUBLIC</strong>
              )}
              <strong>{grant.privilege}</strong>
              <small>
                Granted by{" "}
                {grant.grantorId === "unreported"
                  ? "Not reported"
                  : roleName(graph, grant.grantorId)}{" "}
                · {grant.source} · ACL grant option:{" "}
                {grant.grantable ? "Yes" : "No"}
              </small>
            </div>
          ))}
          {!grants.length && (
            <p className="m-0 text-body-secondary">No items.</p>
          )}
        </div>
      </InspectorAccordionItem>
      <InspectorAccordionItem title="Effective privileges" fields={false}>
        <div className="relationship-list">
          <p className="small text-body-secondary">
            Connected user: {roleName(graph, graph.access.effectiveRoleId)}.
          </p>
          {effective.map((item) => (
            <div className="relationship-item" key={item.objectId}>
              <strong>
                {
                  graph.access.objects.find(
                    (object) => object.id === item.objectId,
                  )?.name
                }
              </strong>
              <span>
                {item.privileges.length
                  ? item.privileges.join(", ")
                  : "No privileges."}
              </span>
            </div>
          ))}
          {graph.connection.adapter === "mysql" &&
            graph.access.mysqlAnalysis &&
            objectIds.length === 1 &&
            objectIds.map((id) => {
              const object = graph.access.objects.find(
                (item) => item.id === id,
              );
              if (!object) return null;
              const allowed = mysqlPrivilegesForObject(object).filter(
                (privilege) =>
                  analyzeMysqlPermission(
                    graph.access,
                    graph.access.effectiveRoleId,
                    id,
                    privilege,
                  ).status === "allowed",
              );
              const result = analyzeMysqlPermission(
                graph.access,
                graph.access.effectiveRoleId,
                id,
                "SELECT",
              );
              return (
                <div key={id} className="relationship-item">
                  <strong>{object.name}</strong>
                  <span>
                    {allowed.length
                      ? allowed.join(", ")
                      : MYSQL_ACCESS_STATUS[result.status]}
                  </span>
                  <small>
                    Current session · metadata-derived. Tools → Access analysis
                    shows each scope and inherited role path.
                  </small>
                </div>
              );
            })}
          {graph.connection.adapter === "mysql" &&
            graph.access.mysqlAnalysis &&
            objectIds.length !== 1 && (
              <p>
                Select an object to inspect its current-session effective
                privileges.
              </p>
            )}
          {!effective.length &&
            !(
              graph.connection.adapter === "mysql" && graph.access.mysqlAnalysis
            ) && (
              <p className="m-0 text-body-secondary">
                {graph.access.effectivePrivilegesAuthoritative === false
                  ? "Not evaluated by this adapter. Declared grants are shown above; an empty list does not mean access is denied."
                  : "No items."}
              </p>
            )}
          <p className="small text-body-secondary">
            {graph.connection.adapter === "postgresql"
              ? "Includes inherited, PUBLIC and superuser privileges. Schema access, row-security policies and view rules can still restrict operations. Ownership is shown separately."
              : "Global and database grants, active roles, partial revokes and view security affect access. No roles are activated and no privilege-changing statements are executed."}
          </p>
        </div>
      </InspectorAccordionItem>
    </>
  );
}
