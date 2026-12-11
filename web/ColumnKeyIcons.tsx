import { SchemaIcon } from "./SchemaIcon.js";

export function ColumnKeyIcons({
  primaryKey,
  foreignKey,
  ordinary = true,
}: Readonly<{
  primaryKey: boolean;
  foreignKey: boolean;
  ordinary?: boolean;
}>) {
  let label = "Column";
  if (primaryKey) label = "Primary key";
  if (foreignKey)
    label = primaryKey ? "Primary key and foreign key" : "Foreign key";
  if (!primaryKey && !foreignKey && !ordinary) return null;
  return (
    <span
      className="column-key-icons"
      role="img"
      aria-label={label}
      title={label}
    >
      {primaryKey && <SchemaIcon kind="primaryKey" />}
      {foreignKey && <SchemaIcon kind="foreignKey" />}
      {!primaryKey && !foreignKey && <SchemaIcon kind="column" />}
    </span>
  );
}
