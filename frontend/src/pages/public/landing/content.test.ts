import { describe, expect, it } from "vitest";

import { landmarkChanges, type LandmarkRow } from "@/features/regions/landmarks";
import { landing } from "@/i18n/locales/ar/landing";

import { week, type Words } from "./data";

// What the System Administrator edits, as the public pages say it and as the form sends it.
describe("the working days in the footer", () => {
  const days = (off: number[]) => week(off, landing as unknown as Words);

  it("names a range for an unbroken week, wherever it starts", () => {
    expect(days([4, 5])).toBe("الأحد إلى الخميس");
    expect(days([5, 6])).toBe("الاثنين إلى الجمعة");
    expect(days([4])).toBe("السبت إلى الخميس");
    expect(days([])).toBe("الأحد إلى السبت");
  });

  it("names the days one by one when a day off falls between them", () => {
    expect(days([1, 4, 5])).toBe("الأحد، الاثنين، الأربعاء، الخميس");
  });
});

describe("the landmarks sent to the server", () => {
  const ar = { name: "قلعة", description: "وصف" };
  const en = { name: "Castle", description: "Text" };
  const row: LandmarkRow = { ar, en, was: { ar, en } };

  it("sends nothing when nothing changed", () => {
    expect(landmarkChanges([row], 1)).toEqual({});
  });

  it("keeps the reviewed English when a landmark is removed or its English corrected", () => {
    expect(landmarkChanges([row], 2)).toEqual({ landmarks: [ar], landmarks_en: [en] });
    const corrected = { ...en, name: "Citadel" };
    expect(landmarkChanges([{ ...row, en: corrected }], 1)).toEqual({
      landmarks: [ar],
      landmarks_en: [corrected],
    });
  });

  it("leaves the English to the translation for a new or rewritten Arabic text", () => {
    const rewritten = { ...ar, name: "القلعة" };
    expect(landmarkChanges([{ ...row, ar: rewritten }], 1)).toEqual({ landmarks: [rewritten] });
    const added = { ar, en: { name: "", description: "" } };
    expect(landmarkChanges([row, added], 1)).toEqual({ landmarks: [ar, ar] });
  });
});
