import { CacheProvider } from "@emotion/react";
import CssBaseline from "@mui/material/CssBaseline";
import { ThemeProvider } from "@mui/material/styles";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { useTranslation } from "react-i18next";

import { directionOf } from "@/i18n";

import { ltrCache, rtlCache } from "./rtl";
import { createAppTheme } from "./theme";
import { areaDefaults, type ColorArea, type ColorMode } from "./tokens";

const STORAGE_KEY = "csc.color-mode.v3";

interface ColorModeValue {
  area: ColorArea;
  mode: ColorMode;
  toggle: () => void;
  setArea: (area: ColorArea) => void;
}

const ColorModeContext = createContext<ColorModeValue>({
  area: "public",
  mode: areaDefaults.public,
  toggle: () => undefined,
  setArea: () => undefined,
});

function readMode(): ColorMode {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // Storage unavailable: fall through to the system's preference.
  }
  if (typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: light)").matches)
    return "light";
  return "dark";
}

/**
 * One colour mode for the whole site: the public pages, every role's workspace and the dialogs follow
 * the same choice, made once with any toggle and remembered in this browser. Before any choice it
 * follows the system's preference (dark when there is none). The areas remain only as a label.
 */
export function ColorModeProvider({ children }: { children: ReactNode }) {
  const [area, setArea] = useState<ColorArea>("public");
  const [mode, setMode] = useState<ColorMode>(readMode);
  // The language decides the direction: Arabic right to left, English left to right.
  const { i18n } = useTranslation();
  const direction = directionOf(i18n.language);
  const theme = useMemo(() => createAppTheme(mode, direction), [mode, direction]);

  const toggle = useCallback(() => {
    setMode((now) => {
      const next: ColorMode = now === "light" ? "dark" : "light";
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Storage may be unavailable (private window): the choice lasts for this visit.
      }
      return next;
    });
  }, []);

  useEffect(() => {
    document.documentElement.dataset.colorMode = mode;
  }, [mode]);

  const value = useMemo(() => ({ area, mode, toggle, setArea }), [area, mode, toggle]);

  return (
    <ColorModeContext.Provider value={value}>
      <CacheProvider value={direction === "rtl" ? rtlCache : ltrCache}>
        <ThemeProvider theme={theme}>
          <CssBaseline enableColorScheme />
          {children}
        </ThemeProvider>
      </CacheProvider>
    </ColorModeContext.Provider>
  );
}

export function useColorMode(): ColorModeValue {
  return useContext(ColorModeContext);
}

/** Called by the layout of an area so the right default mode applies to its pages. */
export function useColorArea(area: ColorArea) {
  const { setArea } = useColorMode();
  useEffect(() => setArea(area), [area, setArea]);
}
