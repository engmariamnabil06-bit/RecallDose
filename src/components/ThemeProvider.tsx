import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { Moon, Sun } from "lucide-react";

type ThemeMode = "dark" | "light";
type ThemeContextValue = { theme: ThemeMode; toggleTheme: () => void };
const ThemeContext = createContext<ThemeContextValue | null>(null);

function getInitialTheme(): ThemeMode {
  try {
    return window.localStorage.getItem("rd-theme") === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      "content",
      theme === "dark" ? "#14101F" : "#F8F6FC",
    );
    try {
      window.localStorage.setItem("rd-theme", theme);
    } catch {
      // Keep the selected theme for this session when storage is unavailable.
    }
  }, [theme]);

  const toggleTheme = () => setTheme((current) => current === "dark" ? "light" : "dark");

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

function useThemeMode() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("ThemeToggleButton must be used inside ThemeProvider.");
  return value;
}

export function ThemeToggleButton({
  className = "",
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  const { theme, toggleTheme } = useThemeMode();
  const nextMode = theme === "dark" ? "light" : "dark";

  return (
    <button
      type="button"
      className={"rd-theme-toggle " + className}
      onClick={toggleTheme}
      aria-label={"Switch to " + nextMode + " mode"}
      title={"Switch to " + nextMode + " mode"}
      aria-pressed={theme === "light"}
    >
      <span className="rd-theme-toggle-icon" aria-hidden="true">
        {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
      </span>
      {!compact && <span>{theme === "dark" ? "Light mode" : "Dark mode"}</span>}
    </button>
  );
}
