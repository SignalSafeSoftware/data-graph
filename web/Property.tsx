export function Property({
  label,
  value,
}: {
  label: string;
  value: string | number | boolean | null | undefined;
}) {
  return (
    <label className="property-field">
      <span>{label}</span>
      <input
        className="form-control form-control-sm"
        readOnly
        value={
          value === null || value === undefined
            ? "—"
            : typeof value === "boolean"
              ? value
                ? "Yes"
                : "No"
              : String(value)
        }
      />
    </label>
  );
}
