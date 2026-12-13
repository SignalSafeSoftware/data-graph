export function value(row: Record<string, unknown>, key: string): string {
  const raw = row[key];
  if (raw === null || raw === undefined) return "";
  switch (typeof raw) {
    case "function":
      return Function.prototype.toString.call(raw);
    case "string":
      return raw;
    case "number":
    case "boolean":
    case "bigint":
    case "symbol":
      return raw.toString();
    default:
      return JSON.stringify(raw);
  }
}
export function number(
  row: Record<string, unknown>,
  key: string,
): number | null {
  const raw = row[key];
  if (raw === null || raw === undefined) return null;
  const result = Number(raw);
  return Number.isFinite(result) && result >= 0 ? result : null;
}
