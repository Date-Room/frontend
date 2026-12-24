/**
 * Light / dark, persisted.
 *
 * Applied as `data-theme` on <html>, which flips every token in one go —
 * the same mechanism `.theme-admin` already uses for the admin palette.
 * Nothing component-level has to know about the mode.
 *
 * Worth recording what this does NOT buy: on an OLED phone, dark pixels are
 * switched off, so light mode draws MORE power and runs warmer. It is here
 * for daylight legibility and preference, not battery.
 */
import { txMark } from "@/i18n/tx";

export type ThemeMode = "dark" | "light" | "system";

const KEY = "dr_theme_mode";

/**
 * Whether the appearance picker is offered at all.
 *
 * Parked until after the mobile store release so the two clients look the
 * same while that ships. Nothing is deleted: the `[data-theme="light"]`
 * palette, the fill/ink token split, the hairline and elevation tokens and
 * every light-mode override stay in index.css. Turning it back on is
 * flipping this to `true`.
 *
 * While it is `false` a stored preference is IGNORED rather than cleared, so
 * anyone who had chosen light gets it back unchanged when it returns.
 */
export const LIGHT_MODE_ENABLED = false;

export const THEME_MODES: ThemeMode[] = ["dark", "light", "system"];

export const THEME_MODE_LABELS: Record<ThemeMode, string> = {
  dark: txMark("Dark"),
  light: txMark("Light"),
  system: txMark("Match device"),
};

/** Dark is the default: DateRoom is a candle-lit product by design. */
export function loadThemeMode(): ThemeMode {
  if (!LIGHT_MODE_ENABLED) return "dark";
  try {
    const raw = localStorage.getItem(KEY);
    return raw === "light" || raw === "system" ? raw : "dark";
  } catch {
    // Private mode / storage disabled — fall back rather than throw.
    return "dark";
  }
}

export function saveThemeMode(mode: ThemeMode): void {
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    /* best-effort */
  }
}

/** What the setting resolves to right now. */
export function resolveTheme(mode: ThemeMode): "dark" | "light" {
  // Belt and braces: `system` on a light-set OS would otherwise still
  // resolve light for anyone whose stored mode never goes through load.
  if (!LIGHT_MODE_ENABLED) return "dark";
  if (mode !== "system") return mode;
  try {
    return window.matchMedia("(prefers-color-scheme: light)").matches
      ? "light"
      : "dark";
  } catch {
    return "dark";
  }
}

/**
 * Puts the resolved theme on <html>.
 *
 * Only `light` sets the attribute; dark is the bare `:root`, so the absence
 * of the attribute is the dark theme rather than a third state to maintain.
 */
export function applyTheme(mode: ThemeMode): "dark" | "light" {
  const resolved = resolveTheme(mode);
  const root = document.documentElement;
  if (resolved === "light") {
    root.setAttribute("data-theme", "light");
  } else {
    root.removeAttribute("data-theme");
  }
  return resolved;
}
