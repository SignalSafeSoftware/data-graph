import { z } from "zod";
import { createContext, useContext, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useSiteThemeStyles } from "@signalsafe/content-editor-react/useSiteThemeStyles";
export const THEMES = ["Sandstone", "Flatly", "Slate"] as const;
export type Theme = (typeof THEMES)[number];
export type ColorMode = "light" | "dark";
interface Appearance {
  theme: Theme;
  mode: ColorMode;
  setTheme: (theme: Theme) => void;
  setMode: (mode: ColorMode) => void;
}
const context = createContext<Appearance | undefined>(undefined);
export async function loadTheme(theme: string): Promise<string> {
  const loaders = {
    Sandstone: () => import("bootswatch/dist/sandstone/bootstrap.min.css?raw"),
    Flatly: () => import("bootswatch/dist/flatly/bootstrap.min.css?raw"),
    Slate: () => import("bootswatch/dist/slate/bootstrap.min.css?raw"),
  };
  const key = THEMES.find((t) => t === theme);
  if (!key) throw new Error("Unknown theme");
  // Bootswatch's optional hosted fonts are omitted; the app stays self-contained.
  return (await loaders[key]()).default.replace(
    /@import\s+url\([^)]*\)\s*;/g,
    "",
  );
}
const appearanceSchema = z.strictObject({
  theme: z.enum(THEMES),
  mode: z.enum(["light", "dark"]),
});
function savedAppearance() {
  try {
    return appearanceSchema.parse(
      JSON.parse(
        localStorage.getItem("database-graph.appearance.v1") ?? "null",
      ),
    );
  } catch {
    return { theme: "Sandstone" as const, mode: "light" as const };
  }
}
function persist(nextTheme: Theme, nextMode: ColorMode) {
  try {
    localStorage.setItem(
      "database-graph.appearance.v1",
      JSON.stringify({ theme: nextTheme, mode: nextMode }),
    );
  } catch {
    /* Theme still applies when browser storage is unavailable. */
  }
}
export function AppearanceProvider({
  children,
}: Readonly<{ children: ReactNode }>) {
  const [saved] = useState(savedAppearance);
  const [theme, setTheme] = useState<Theme>(saved.theme);
  const [mode, setMode] = useState<ColorMode>(saved.mode);
  const value = useMemo(
    () => ({
      theme,
      mode,
      setTheme: (next: Theme) => {
        setTheme(next);
        persist(next, mode);
      },
      setMode: (next: ColorMode) => {
        setMode(next);
        persist(theme, next);
      },
    }),
    [theme, mode],
  );
  useSiteThemeStyles(
    theme,
    loadTheme,
    theme === "Slate" ? "dark" : "light",
    mode,
  );
  return <context.Provider value={value}>{children}</context.Provider>;
}
export function useAppearance() {
  const appearance = useContext(context);
  if (!appearance) throw new Error("Appearance provider is required");
  return appearance;
}
