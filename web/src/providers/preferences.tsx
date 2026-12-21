import * as React from "react";

export type ThemePreference = "light" | "dark" | "system";
export type DefaultTaskView = "list" | "board";

const THEME_KEY = "taskflow.theme";
const VIEW_KEY = "taskflow.default-view";

interface PreferencesContextValue {
  theme: ThemePreference;
  resolvedTheme: "light" | "dark";
  defaultView: DefaultTaskView;
  setTheme: (theme: ThemePreference) => void;
  setDefaultView: (view: DefaultTaskView) => void;
  resetPreferences: () => void;
}

const PreferencesContext = React.createContext<PreferencesContextValue | null>(null);

function isTheme(value: unknown): value is ThemePreference {
  return value === "light" || value === "dark" || value === "system";
}

function isView(value: unknown): value is DefaultTaskView {
  return value === "list" || value === "board";
}

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private mode or disabled storage: preferences still work for this session.
  }
}

function getStoredTheme(): ThemePreference {
  const stored = readStorage(THEME_KEY);
  return isTheme(stored) ? stored : "system";
}

function getStoredView(): DefaultTaskView {
  const stored = readStorage(VIEW_KEY);
  return isView(stored) ? stored : "list";
}

function systemPrefersDark(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function resolveTheme(theme: ThemePreference): "light" | "dark" {
  if (theme === "system") return systemPrefersDark() ? "dark" : "light";
  return theme;
}

export function applyThemeToDocument(theme: ThemePreference): void {
  const resolved = resolveTheme(theme);
  const root = document.documentElement;
  root.classList.toggle("dark", resolved === "dark");
  root.style.colorScheme = resolved;
}

/** Applies the persisted theme before React renders to avoid a flash. */
export function applyStoredTheme(): void {
  applyThemeToDocument(getStoredTheme());
}

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = React.useState<ThemePreference>(() => getStoredTheme());
  const [defaultView, setDefaultViewState] = React.useState<DefaultTaskView>(() => getStoredView());
  const [systemDark, setSystemDark] = React.useState<boolean>(() => systemPrefersDark());

  React.useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    media.addEventListener("change", listener);
    return () => media.removeEventListener("change", listener);
  }, []);

  const resolvedTheme: "light" | "dark" =
    theme === "system" ? (systemDark ? "dark" : "light") : theme;

  React.useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme, systemDark]);

  const setTheme = React.useCallback((next: ThemePreference) => {
    setThemeState(next);
    writeStorage(THEME_KEY, next);
  }, []);

  const setDefaultView = React.useCallback((next: DefaultTaskView) => {
    setDefaultViewState(next);
    writeStorage(VIEW_KEY, next);
  }, []);

  const resetPreferences = React.useCallback(() => {
    setThemeState("system");
    setDefaultViewState("list");
    try {
      window.localStorage.removeItem(THEME_KEY);
      window.localStorage.removeItem(VIEW_KEY);
    } catch {
      // Ignore unavailable storage.
    }
  }, []);

  const value = React.useMemo<PreferencesContextValue>(
    () => ({
      theme,
      resolvedTheme,
      defaultView,
      setTheme,
      setDefaultView,
      resetPreferences,
    }),
    [theme, resolvedTheme, defaultView, setTheme, setDefaultView, resetPreferences],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesContextValue {
  const context = React.useContext(PreferencesContext);
  if (!context) {
    throw new Error("usePreferences must be used within PreferencesProvider");
  }
  return context;
}
