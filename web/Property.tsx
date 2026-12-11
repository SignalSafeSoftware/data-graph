export function Property({
  label,
  value,
}: Readonly<{
  label: string;
  value: string | number | boolean | null | undefined;
}>) {
  return (
    <label className="property-field">
      <span>{label}</span>
      <input
        className="form-control form-control-sm"
        readOnly
        value={propertyText(value)}
      />
    </label>
  );
}

function propertyText(
  value: string | number | boolean | null | undefined,
): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}
