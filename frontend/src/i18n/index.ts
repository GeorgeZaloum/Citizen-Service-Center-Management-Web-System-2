import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import { admin } from "./locales/ar/admin";
import { common } from "./locales/ar/common";
import { errors } from "./locales/ar/errors";
import { feedback } from "./locales/ar/feedback";
import { landing } from "./locales/ar/landing";
import { notifications } from "./locales/ar/notifications";
import { requests } from "./locales/ar/requests";
import { services } from "./locales/ar/services";
import { ui } from "./locales/ar/ui";
import { admin as adminEn } from "./locales/en/admin";
import { common as commonEn } from "./locales/en/common";
import { errors as errorsEn } from "./locales/en/errors";
import { feedback as feedbackEn } from "./locales/en/feedback";
import { landing as landingEn } from "./locales/en/landing";
import { notifications as notificationsEn } from "./locales/en/notifications";
import { requests as requestsEn } from "./locales/en/requests";
import { services as servicesEn } from "./locales/en/services";
import { ui as uiEn } from "./locales/en/ui";

// Arabic (default, right to left) and English (left to right). The language is chosen from the
// header and remembered in this browser; the page's `lang` and `dir`, the theme's direction and the
// style cache follow it (see ColorModeProvider).
export type Language = "ar" | "en";
export const LANGUAGE_STORAGE_KEY = "csc.language";

export const defaultNS = "common";
export const resources = {
  ar: { common, errors, ui, services, requests, notifications, feedback, landing, admin },
  en: {
    common: commonEn,
    errors: errorsEn,
    ui: uiEn,
    services: servicesEn,
    requests: requestsEn,
    notifications: notificationsEn,
    feedback: feedbackEn,
    landing: landingEn,
    admin: adminEn,
  },
} as const;

function savedLanguage(): Language {
  try {
    return localStorage.getItem(LANGUAGE_STORAGE_KEY) === "en" ? "en" : "ar";
  } catch {
    return "ar";
  }
}

export function directionOf(language: string): "rtl" | "ltr" {
  return language === "en" ? "ltr" : "rtl";
}

function applyToDocument(language: string) {
  if (typeof document === "undefined") return;
  document.documentElement.lang = language;
  document.documentElement.dir = directionOf(language);
}

void i18n.use(initReactI18next).init({
  resources,
  lng: savedLanguage(),
  fallbackLng: "ar",
  defaultNS,
  ns: ["common", "errors", "ui", "services", "requests", "notifications", "feedback", "landing", "admin"],
  interpolation: { escapeValue: false },
  returnNull: false,
});
applyToDocument(i18n.language);
i18n.on("languageChanged", applyToDocument);

/** Switches the language of the whole site and remembers it in this browser. */
export function setLanguage(language: Language) {
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Storage unavailable (private window): the choice lasts for this visit.
  }
  void i18n.changeLanguage(language);
}

export default i18n;
