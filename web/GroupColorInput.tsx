import { BOOTSTRAP_COLORS } from "./groupColors.js";
const bootstrapColors = new Set<string>(BOOTSTRAP_COLORS);
export function GroupColorInput({
  label,
  value,
  onChange,
  foreground = false,
}: Readonly<{
  label: string;
  value: string;
  onChange: (value: string) => void;
  foreground?: boolean;
}>) {
  return (
    <select
      className={
        "form-select form-select-sm" +
        (bootstrapColors.has(value) ? ` text-bg-${value}` : "")
      }
      aria-label={label}
      style={{ width: foreground ? "23ch" : "19ch", maxWidth: "100%" }}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">
        {foreground ? "Automatic contrast" : "Automatic"}
      </option>
      {BOOTSTRAP_COLORS.map((color) => (
        <option key={color} value={color}>
          {color.charAt(0).toUpperCase() + color.slice(1)}
        </option>
      ))}
    </select>
  );
}
