import i18n from "@/i18n";

// Month and weekday names in the page's language, always with Latin digits (consistent with phone
// numbers and national IDs): Arabic names in Arabic, English names in English.
function currentLocale(): string {
  return i18n.language === "en" ? "en-GB" : "ar-SY-u-nu-latn";
}

const formatters = new Map<string, Intl.DateTimeFormat | Intl.NumberFormat>();

/** A date or number formatter for the current language, built once per language and options. */
export function localized<T extends Intl.DateTimeFormatOptions | Intl.NumberFormatOptions>(
  kind: "date" | "number",
  options: T,
) {
  return {
    format(value: Date | number): string {
      const locale = currentLocale();
      const key = `${kind}|${locale}|${JSON.stringify(options)}`;
      let formatter = formatters.get(key);
      if (!formatter) {
        formatter =
          kind === "date"
            ? new Intl.DateTimeFormat(locale, options as Intl.DateTimeFormatOptions)
            : new Intl.NumberFormat(locale, options as Intl.NumberFormatOptions);
        formatters.set(key, formatter);
      }
      return formatter.format(value as never);
    },
  };
}

const dateFormatter = localized("date", { day: "numeric", month: "long", year: "numeric" });
const dateTimeFormatter = localized("date", {
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
const numberFormatter = localized("number", {});

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "—" : dateFormatter.format(date);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "—" : dateTimeFormatter.format(date);
}

export function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

/** Items joined as in a sentence of the current language: "أ، ب، ج" / "a, b, c". */
export function joinList(items: readonly string[]): string {
  return items.join(i18n.t("list.separator", { ns: "common" }));
}

/** Alternatives: "أ أو ب" / "a or b". */
export function joinOr(items: readonly string[]): string {
  return items.join(i18n.t("list.or", { ns: "common" }));
}

/** An amount in Syrian pounds with the currency in the current language: "1,250 ل.س" / "1,250 SYP". */
export function formatMoney(value: number): string {
  return `${formatNumber(value)} ${i18n.t("money.currency", { ns: "common" })}`;
}

/** "08:00:00" → "08:00" (the API sends times with seconds). */
export function formatTime(time: string | null | undefined): string {
  if (!time) return "—";
  return time.slice(0, 5);
}

/** Seconds → "mm:ss" for the lockout countdown. */
export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

/** Initials for avatars: first letters of the first two words. */
export function initials(fullName: string): string {
  return fullName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0))
    .join("");
}
