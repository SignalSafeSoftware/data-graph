export function GroupTextInput({
  label,
  value,
  maxLength,
  onCommit,
}: Readonly<{
  label: string;
  value: string;
  maxLength: number;
  onCommit: (value: string) => void;
}>) {
  return (
    <input
      key={value}
      className="form-control form-control-sm"
      aria-label={label}
      style={{ width: "100%" }}
      defaultValue={value}
      maxLength={maxLength}
      onBlur={(event) => {
        if (event.target.value !== value) onCommit(event.target.value);
      }}
    />
  );
}
