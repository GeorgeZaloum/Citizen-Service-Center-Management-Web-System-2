import type { GovernorateDetail, GovernorateSummary, Region, Wing } from "@/features/regions/types";

import { errors, ok, type MockResponse } from "../core";
import type { Route } from "../router";

// The mock server's emblem data: the same mapping as `seed_governorates` on the server. The full
// articles live on the server; the mock keeps one short paragraph each, and the photos are smaller
// copies of the server's ones in public/governorates/<slug>.jpg.

const REGIONS: Region[] = [
  {
    slug: "coastal",
    name: "الإقليم الغربي (الساحلي)",
    description: "الساحل والجبال المطلة على المتوسط.",
    order: 1,
    governorates: ["latakia", "tartus"],
  },
  {
    slug: "north",
    name: "الإقليم الشمالي",
    description: "حلب وإدلب وسهول الشمال.",
    order: 2,
    governorates: ["aleppo", "idlib"],
  },
  {
    slug: "center",
    name: "الإقليم الأوسط",
    description: "حمص وحماة على ضفاف العاصي.",
    order: 3,
    governorates: ["homs", "hama"],
  },
  {
    slug: "south",
    name: "الإقليم الجنوبي",
    description: "دمشق وحوران والجولان وجبل العرب.",
    order: 4,
    governorates: ["damascus", "rif-dimashq", "daraa", "as-suwayda", "quneitra"],
  },
  {
    slug: "east",
    name: "الإقليم الشرقي",
    description: "الجزيرة السورية ووادي الفرات.",
    order: 5,
    governorates: ["deir-ez-zor", "raqqa", "hasakah"],
  },
];

type Seed = [slug: string, name: string, wing: Wing, feather: number, summary: string];

const SEEDS: Seed[] = [
  ["homs", "حمص", "RIGHT", 1, "مدينة ابن الوليد في قلب سوريا، عقدة الطرق بين الساحل والداخل."],
  ["hama", "حماة", "RIGHT", 2, "مدينة النواعير على نهر العاصي، وحدائقها الممتدة على ضفتيه."],
  ["idlib", "إدلب", "RIGHT", 3, "أرض الزيتون والمدن المنسية، بتلالها الكلسية وقراها الأثرية."],
  ["aleppo", "حلب", "RIGHT", 4, "الشهباء، من أقدم المدن المأهولة في العالم، بقلعتها وأسواقها المسقوفة."],
  ["raqqa", "الرقة", "RIGHT", 5, "مدينة الرشيد على الفرات، وبوابة الجزيرة السورية."],
  ["deir-ez-zor", "دير الزور", "RIGHT", 6, "لؤلؤة الفرات، بجسرها المعلق وقربها من دورا أوروبوس وماري."],
  ["hasakah", "الحسكة", "RIGHT", 7, "سلة سوريا الغذائية في أقصى الشمال الشرقي، على نهر الخابور."],
  ["damascus", "دمشق", "LEFT", 1, "أقدم عاصمة مأهولة في التاريخ، بجامعها الأموي ومدينتها القديمة."],
  ["rif-dimashq", "ريف دمشق", "LEFT", 2, "الغوطة وجبال القلمون ومعلولا، تحيط بالعاصمة من كل جانب."],
  ["quneitra", "القنيطرة", "LEFT", 3, "بوابة الجولان، على سفوح جبل الشيخ."],
  ["daraa", "درعا", "LEFT", 4, "سهل حوران وخيره، ومسرح بصرى الروماني."],
  ["as-suwayda", "السويداء", "LEFT", 5, "جبل العرب وحجارته البازلتية السوداء وكرومه."],
  ["tartus", "طرطوس", "LEFT", 6, "مدينة الساحل وجزيرة أرواد وقلعة المرقب."],
  ["latakia", "اللاذقية", "LEFT", 7, "عروس الساحل، وأوغاريت مهد أول أبجدية في التاريخ."],
];

function regionOf(slug: string): Region {
  return REGIONS.find((region) => region.governorates.includes(slug)) ?? REGIONS[0];
}

function summaryOf([slug, name, wing, feather, summary]: Seed): GovernorateSummary {
  const region = regionOf(slug);
  return {
    slug,
    name,
    region: { slug: region.slug, name: region.name },
    wing,
    feather_order: feather,
    summary,
    image_url: `/governorates/${slug}.jpg`,
    image_author: "",
    image_license: "",
    image_source_url: "",
    image_alt: name,
  };
}

const ORDERED = [...SEEDS].sort((a, b) => (a[2] === b[2] ? a[3] - b[3] : a[2] === "RIGHT" ? -1 : 1));

function detailOf(slug: string): GovernorateDetail {
  const index = ORDERED.findIndex((seed) => seed[0] === slug);
  if (index < 0) errors.notFound("Governorate not found.");
  const seed = ORDERED[index];
  const neighbour = (offset: number) => {
    const other = ORDERED[(index + offset + ORDERED.length) % ORDERED.length];
    return { slug: other[0], name: other[1] };
  };
  return {
    ...summaryOf(seed),
    article: `${seed[4]}\n\nهذا نص تجريبي من خادم المحاكاة؛ المقال الكامل يأتي من الخادم الحقيقي.`,
    landmarks: [{ name: `معالم ${seed[1]}`, description: "تفاصيل المعالم في المقال الكامل." }],
    previous: neighbour(-1),
    next: neighbour(1),
  };
}

function regions(): MockResponse {
  return ok({ regions: REGIONS }, "Regions");
}

function governorates(): MockResponse {
  return ok({ governorates: ORDERED.map(summaryOf) }, "Governorates");
}

function governorate(slug: string): MockResponse {
  return ok({ governorate: detailOf(slug) }, "Governorate");
}

export const regionRoutes: Route[] = [
  ["GET", /^\/regions\/$/, () => regions()],
  ["GET", /^\/regions\/governorates\/$/, () => governorates()],
  ["GET", /^\/regions\/governorates\/([a-z-]+)\/$/, (_request, [slug]) => governorate(slug)],
];
