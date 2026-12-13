import type { Node, Edge } from "@xyflow/react";
import type { DatabaseGraph } from "../shared/contracts/graph.js";
import type { PermissionGrant } from "../shared/contracts/access.js";
import type { Selection } from "./selection.js";
import type { SchemaIconKind } from "./SchemaIcon.js";
import type { Point, RouteLabel } from "./routing.js";
export type AccessPathState =
  "active" | "inactive" | "restricted" | "unknown" | "normal";
export type AccessNode = Node<
  {
    label: string;
    fullLabel?: string;
    groupKey?: string;
    kind: string;
    icon: SchemaIconKind;
    selection: Selection;
    summary: string[];
    pathState: AccessPathState;
    dimmed: boolean;
    key: string;
  },
  "access"
>;
export type AccessEdge = Edge<
  {
    label: string;
    pathState: AccessPathState;
    highlighted: boolean;
    fullLabel: string;
    route?: Point[];
    labelBox?: RouteLabel;
  },
  "access"
>;
export const ACCESS_WIDTH = 300,
  ACCESS_HEIGHT = 142;
export const accessRoleNodeId = (id: string) =>
  JSON.stringify(["access", "role", id]);
export const accessObjectNodeId = (id: string) =>
  JSON.stringify(["access", "permission", id]);
export const publicId = "access:public";
export interface AccessModel {
  nodes: AccessNode[];
  edges: AccessEdge[];
  context: string;
  limited: boolean;
}
export interface GrantGroup {
  source: string;
  target: string;
  grants: PermissionGrant[];
}
export interface PathMarks {
  edges: Map<string, AccessPathState>;
  nodes: Map<string, AccessPathState>;
}
export type Memberships = DatabaseGraph["access"]["memberships"];
export type Focus = { userId: string; activeOnly?: boolean };
