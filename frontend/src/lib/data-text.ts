import i18n from "@/i18n";

/**
 * Text written by people (service names, descriptions, field labels, department names…) comes from
 * the server in both languages: `name` in Arabic and `name_en` in English, translated when it was
 * written and reviewed by its author. These helpers pick the one of the page's language, so switching
 * the language needs no request. An empty English falls back to the Arabic.
 *
 * Call them while rendering a component that uses `useTranslation`, so it renders again when the
 * language changes. Forms that edit the content always read the Arabic (and the English) fields
 * themselves, never these.
 */
export function isEnglish(): boolean {
  return i18n.language === "en";
}

type Texts = object | null | undefined;

function read(source: Texts, key: string): unknown {
  return source ? (source as Record<string, unknown>)[key] : undefined;
}

/** `name` / `name_en` (or any `<key>` / `<key>_en`) in the page's language. */
export function tx(source: Texts, key = "name"): string {
  const arabic = read(source, key);
  if (isEnglish()) {
    const english = read(source, `${key}_en`);
    if (typeof english === "string" && english.trim()) return english;
  }
  return typeof arabic === "string" ? arabic : "";
}

/** A list in the page's language (drop-down options, article paragraphs), item by item. */
export function txList(source: Texts, key: string): string[] {
  const arabic = (read(source, key) as string[] | undefined) ?? [];
  if (!isEnglish()) return arabic;
  const english = (read(source, `${key}_en`) as string[] | undefined) ?? [];
  return arabic.map((item, index) => (english[index]?.trim() ? english[index] : item));
}

/** The text to show for one drop-down option (the stored answer is always the Arabic option). */
export function txOption(source: Texts, option: string): string {
  if (!isEnglish()) return option;
  const options = (read(source, "options") as string[] | undefined) ?? [];
  const english = (read(source, "options_en") as string[] | undefined) ?? [];
  const index = options.indexOf(option);
  return index >= 0 && english[index]?.trim() ? english[index] : option;
}

/** Landmarks ({name, description}) of a governorate in the page's language. */
export function txPairs<T extends { name: string; description: string }>(source: Texts, key: string): T[] {
  const arabic = (read(source, key) as T[] | undefined) ?? [];
  if (!isEnglish()) return arabic;
  const english = (read(source, `${key}_en`) as T[] | undefined) ?? [];
  return arabic.map((item, index) => ({
    ...item,
    name: english[index]?.name?.trim() || item.name,
    description: english[index]?.description?.trim() || item.description,
  }));
}
