const ICONS = {
  sequence: "bi-123",
  enum: "bi-list-ul",
  domain: "bi-tag",
  function: "bi-braces",
  procedure: "bi-terminal",
  trigger: "bi-lightning",
  partition: "bi-layout-split",
  policy: "bi-shield-check",
  user: "bi-person",
  role: "bi-people",
  permission: "bi-shield-lock",
  group: "bi-folder",
  database: "bi-database",
  view: "bi-window",
  materializedView: "bi-window-stack",
  index: "bi-list-ol",
  constraint: "bi-shield-check",
  table: "bi-table",
  column: "bi-layout-three-columns",
  foreignKey: "bi-link-45deg",
  primaryKey: "bi-key",
} as const;
export type SchemaIconKind = keyof typeof ICONS;
export function SchemaIcon({ kind }: Readonly<{ kind: SchemaIconKind }>) {
  return <i className={"bi schema-icon " + ICONS[kind]} aria-hidden="true" />;
}
