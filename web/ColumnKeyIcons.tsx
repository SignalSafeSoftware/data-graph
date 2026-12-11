import { SchemaIcon } from "./SchemaIcon.js";

export function ColumnKeyIcons({
  primaryKey,
  foreignKey,
  ordinary = true,
}: {
  primaryKey: boolean;
  foreignKey: boolean;
  ordinary?: boolean;
}) {
  const label =
    primaryKey && foreignKey
      ? "Primary key and foreign key"
      : primaryKey
        ? "Primary key"
        : foreignKey
          ? "Foreign key"
          : "Column";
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
