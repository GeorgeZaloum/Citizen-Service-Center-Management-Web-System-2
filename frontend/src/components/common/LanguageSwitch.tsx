import Button from "@mui/material/Button";
import Tooltip from "@mui/material/Tooltip";
import { useTranslation } from "react-i18next";

import { setLanguage } from "@/i18n";

/** Switches the site between Arabic and English (shows the other language's short name). */
export function LanguageSwitch({ fullName = false }: { fullName?: boolean }) {
  const { t, i18n } = useTranslation("landing");
  const next = i18n.language === "en" ? "ar" : "en";
  return (
    <Tooltip title={t("language.switchTo")}>
      <Button
        onClick={() => setLanguage(next)}
        aria-label={t("language.label")}
        lang={next}
        color="inherit"
        sx={{
          minWidth: 44,
          minHeight: 44,
          px: fullName ? 2 : 1,
          // The same tone as the icon buttons beside it (sun/moon, notifications) in both modes.
          color: "action.active",
          "&:hover": { color: "text.primary" },
          fontWeight: 600,
          letterSpacing: "0.04em",
          fontFamily: next === "ar" ? "'IBM Plex Sans Arabic', sans-serif" : "Alexandria, sans-serif",
        }}
      >
        {fullName ? t("language.switchTo") : t("language.short")}
      </Button>
    </Tooltip>
  );
}
