import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { notifications as ar } from "@/i18n/locales/ar/notifications";
import { notifications as en } from "@/i18n/locales/en/notifications";

// The events come from the server's contract: a new one without its texts would show its key on the page.
const contract = readFileSync("../backend/docs/openapi.yaml", "utf8").replace(/\r\n/g, "\n");
const events = [
  ...(/\n {4}NotificationEventEnum:\n {6}enum:\n((?: {6}- \w+\n)+)/.exec(contract)?.[1] ?? "").matchAll(
    /- (\w+)/g,
  ),
].map((match) => match[1]);

describe("the texts of the notification events", () => {
  it("name every event of the server in both languages", () => {
    expect(events.length).toBeGreaterThan(15);
    for (const texts of [ar, en]) expect(events.filter((event) => !(event in texts.events))).toEqual([]);
  });

  it("explain the same email events and placeholders in both languages", () => {
    expect(Object.keys(en.eventInfo).sort()).toEqual(Object.keys(ar.eventInfo).sort());
    expect(Object.keys(en.placeholders).sort()).toEqual(Object.keys(ar.placeholders).sort());
  });
});
