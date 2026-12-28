import { useQueries } from "@tanstack/react-query";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import type { CalendarDay, CatalogService } from "@/api/contracts";
import { serverAsset } from "@/app/native/app-target";
import { getCalendarMonth } from "@/features/center-settings/api";
import { useCenterSettings } from "@/features/center-settings/hooks";
import { useGovernorates, useRegions } from "@/features/regions";
import { usePlaceNames } from "@/features/regions/use-place-names";
import { useCatalog, useCatalogDepartments, useFeaturedDepartments } from "@/features/services/hooks";
import type { Language } from "@/i18n";
import { landing } from "@/i18n/locales/ar/landing";
import { landing as landingEn } from "@/i18n/locales/en/landing";
import { tx } from "@/lib/data-text";

// Everything the welcome page shows comes from the project's public API: the catalog, the departments
// the administrator chose, the governorates, the center's hours and its working calendar.

type Widen<T> = T extends string
  ? string
  : T extends readonly (infer I)[]
    ? Widen<I>[]
    : { [K in keyof T]: Widen<T[K]> };
export type Words = Widen<typeof landing>;
const WORDS: Record<Language, Words> = { ar: landing, en: landingEn as unknown as Words };

/** Fills the {{places}} of a sentence. */
export const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");

export function useWords() {
  const { i18n } = useTranslation("landing");
  const lang: Language = i18n.language === "en" ? "en" : "ar";
  const l = WORDS[lang];
  return useMemo(() => {
    const num = (n: number) => n.toLocaleString(lang === "ar" ? "ar-SY-u-nu-arab" : "en-US");
    return {
      lang,
      l,
      w: l.welcome,
      num,
      days: (n: number) => {
        const s = l.servicesIntro as unknown as Record<string, string>;
        const plural = new Intl.PluralRules(lang).select(n);
        return fill(s[`days_${plural}`] ?? s.days_other, { n: num(n) });
      },
      cost: (service: CatalogService) =>
        service.is_free ? l.servicesIntro.free : `${num(service.total_cost)} ${l.servicesIntro.currency}`,
      /** "15:00:00" → "3 بعد الظهر" / "3 pm" */
      hour: (time: string) => {
        const [h, m] = time.split(":").map(Number);
        const text = `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, "0")}` : ""}`;
        return fill(h < 12 ? l.welcome.am : l.welcome.pm, { hour: text });
      },
    };
  }, [lang, l]);
}

export interface Place {
  slug: string;
  name: string;
  text: string;
  region: string;
  photo: string;
}

// The five tail feathers, left to right as the regions lie on the map (the seed's slugs, then the mock's).
const TAIL = ["west", "coastal", "south", "central", "center", "north", "east"];

/** The governorates in the order of the feathers: right wing then left wing, each from the tip to the body. */
export function usePlaces(): { places: Place[]; regions: { slug: string; name: string }[] } {
  const names = usePlaceNames();
  const governorates = useGovernorates().data;
  const regions = useRegions().data;
  return {
    places: [...(governorates ?? [])]
      .sort((a, b) => (a.wing === b.wing ? b.feather_order - a.feather_order : a.wing === "RIGHT" ? -1 : 1))
      .map((g) => ({
        slug: g.slug,
        name: names.governorate(g.slug, g.name),
        text: tx(g, "summary"),
        region: g.region.slug,
        photo: serverAsset(g.image_url) ?? "",
      })),
    regions: [...(regions ?? [])]
      .sort((a, b) => TAIL.indexOf(a.slug) - TAIL.indexOf(b.slug))
      .map((r) => ({ slug: r.slug, name: names.region(r.slug, r.name) })),
  };
}

export function useServices() {
  const catalog = useCatalog({ page_size: 100 });
  const departments = useCatalogDepartments().data;
  const featured = useFeaturedDepartments();
  return {
    services: catalog.data?.items ?? [],
    departments: departments ?? [],
    featured: featured.data ?? [],
    settled: !catalog.isPending && !featured.isPending,
  };
}

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const works = (day: CalendarDay | undefined) =>
  day?.kind === "WORKING" || day?.kind === "EXTRA_WORKDAY";
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** The center today and in the next fourteen days, from the administrator's working calendar. */
export function useToday(now: Date) {
  const center = useCenterSettings().data;
  const months = [0, 1].map((k) => new Date(now.getFullYear(), now.getMonth() + k, 1));
  const [current, following] = useQueries({
    queries: months.map((m) => ({
      queryKey: ["calendar", m.getFullYear(), m.getMonth() + 1],
      queryFn: () => getCalendarMonth(m.getFullYear(), m.getMonth() + 1),
      staleTime: 10 * 60_000,
    })),
  }).map((query) => query.data);
  const days = current
    ? [...current.days, ...(following?.days ?? [])].filter((day) => day.date >= iso(now)).slice(0, 14)
    : [];
  const start = current?.work_start ?? center?.work_start ?? "08:00:00";
  const end = current?.work_end ?? center?.work_end ?? "15:00:00";
  const at = now.getHours() * 60 + now.getMinutes();
  const workday = works(days[0]);
  const open = workday && at >= minutes(start) && at < minutes(end);
  const next = workday && at < minutes(start) ? days[0] : days.slice(1).find(works);
  return { center, days, start, end, open, next, known: days.length > 0, at };
}
