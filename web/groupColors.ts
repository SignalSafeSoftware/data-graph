import { z } from "zod";
export const BOOTSTRAP_COLORS = [
  "primary",
  "secondary",
  "success",
  "danger",
  "warning",
  "info",
  "light",
  "dark",
] as const;
export type BootstrapColor = (typeof BOOTSTRAP_COLORS)[number];
const palette: Record<BootstrapColor, string> = {
  primary: "#0d6efd",
  secondary: "#6c757d",
  success: "#198754",
  danger: "#dc3545",
  warning: "#ffc107",
  info: "#0dcaf0",
  light: "#f8f9fa",
  dark: "#212529",
};
function channels(hex: string): number[] {
  return [1, 3, 5].map((start) =>
    Number.parseInt(hex.slice(start, start + 2), 16),
  );
}
function migrateColor(value: unknown): unknown {
  if (typeof value !== "string" || !/^#[0-9a-f]{6}$/i.test(value)) return value;
  const rgb = channels(value);
  return BOOTSTRAP_COLORS.reduce((best, color) => {
    const distance = (tone: BootstrapColor) =>
      channels(palette[tone]).reduce(
        (sum, channel, index) => sum + (channel - (rgb[index] ?? 0)) ** 2,
        0,
      );
    return distance(color) < distance(best) ? color : best;
  }, BOOTSTRAP_COLORS[0]);
}
export const groupColorSchema = z.preprocess(
  migrateColor,
  z.union([z.literal(""), z.enum(BOOTSTRAP_COLORS)]).optional(),
);
export function resolveGroupColors(
  background?: string,
  foreground?: string,
): { background?: string; foreground?: string } {
  const bg = BOOTSTRAP_COLORS.find((color) => color === background);
  const fg = BOOTSTRAP_COLORS.find((color) => color === foreground);
  const colors: { background?: string; foreground?: string } = {};
  if (bg) colors.background = `var(--bs-${bg})`;
  if (fg) colors.foreground = `var(--bs-${fg})`;
  else if (bg)
    colors.foreground = ["warning", "info", "light"].includes(bg)
      ? "#000000"
      : "#ffffff";
  return colors;
}
