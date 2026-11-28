import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

const ThemeContext = createContext(null);
export const useTheme = () => useContext(ThemeContext);
const KEY = "tm-theme";

const read = () => { try { return localStorage.getItem(KEY) || "system"; } catch { return "system"; } };
const systemDark = () => window.matchMedia?.("(prefers-color-scheme: dark)").matches;

/** `theme` is the preference (light | dark | system); the resolved value is written to <html data-theme>. */
export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(read);

  useEffect(() => {
    const apply = () => {
      const dark = theme === "dark" || (theme === "system" && systemDark());
      document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    };
    apply();
    if (theme !== "system") return undefined;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener?.("change", apply);
    return () => mq.removeEventListener?.("change", apply);
  }, [theme]);

  const setTheme = useCallback((t) => {
    // Briefly enable colour transitions so the switch cross-fades instead of snapping (see .theme-anim in index.css).
    const root = document.documentElement;
    root.classList.add("theme-anim");
    clearTimeout(window.__tmThemeTimer);
    window.__tmThemeTimer = setTimeout(() => root.classList.remove("theme-anim"), 400);
    setThemeState(t);
    try { localStorage.setItem(KEY, t); } catch { /* storage unavailable */ }
  }, []);

  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
