import type { Landmark } from "./types";

/** One landmark in the administrator's form: both languages side by side. */
export interface LandmarkRow {
  ar: Landmark;
  en: Landmark;
  /** What the server holds, for an existing landmark. */
  was?: { ar: Landmark; en: Landmark };
}
export const MAX_LANDMARKS = 12;
export const BLANK: Landmark = { name: "", description: "" };
const same = (a: Landmark, b: Landmark) => a.name === b.name && a.description === b.description;

/** What to send: nothing when nothing changed; the English only when every row still has its own (a new
 *  row, or an Arabic text changed alone, is left to the server's translation). */
export function landmarkChanges(rows: LandmarkRow[], before: number) {
  const touched =
    rows.length !== before || rows.some((r) => !r.was || !same(r.ar, r.was.ar) || !same(r.en, r.was.en));
  if (!touched) return {};
  const stale = (r: LandmarkRow) =>
    !r.en.name.trim() ||
    !r.en.description.trim() ||
    (r.was ? !same(r.ar, r.was.ar) && same(r.en, r.was.en) : false);
  return {
    landmarks: rows.map((r) => r.ar),
    ...(rows.some(stale) ? {} : { landmarks_en: rows.map((r) => r.en) }),
  };
}
