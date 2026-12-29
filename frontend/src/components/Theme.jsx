import { useLayoutEffect, useState } from "react";
import { ThemeContext, useTheme } from "./ThemeContext";

export function ThemeProvider({ children }) {
  const [dark, setDark] = useState(() => {
    const saved = localStorage.getItem("seider.darkMode");
    return saved === null ? Boolean(window.matchMedia?.("(prefers-color-scheme: dark)").matches) : saved === "true";
  });
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.documentElement.style.colorScheme = dark ? "dark" : "light";
    localStorage.setItem("seider.darkMode", String(dark));
  }, [dark]);
  return <ThemeContext.Provider value={{ dark, toggleTheme: () => setDark(value => !value) }}>{children}</ThemeContext.Provider>;
}

export function ThemeToggle({ t, className = "" }) {
  const { dark, toggleTheme } = useTheme();
  const label = dark ? t.themeLight : t.themeDark;
  return <button type="button" className={"theme-control " + className} onClick={toggleTheme} aria-label={label} title={label}>
    <i className={"pi " + (dark ? "pi-sun" : "pi-moon")} aria-hidden="true" />
  </button>;
}
