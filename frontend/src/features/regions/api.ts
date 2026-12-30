import { api } from "@/api/http-client";

import type { GovernorateDetail, GovernorateSummary, Landmark, Region } from "./types";

export const REGION_ENDPOINTS = {
  regions: "/regions/",
  governorates: "/regions/governorates/",
  governorate: (slug: string) => `/regions/governorates/${slug}/`,
  region: (slug: string) => `/regions/${slug}/`,
} as const;

export async function listRegions(): Promise<Region[]> {
  return (
    await api.get<{ regions: Region[] }>(REGION_ENDPOINTS.regions, undefined, { skipSessionExpiry: true })
  ).data.regions;
}

export async function listGovernorates(): Promise<GovernorateSummary[]> {
  const envelope = await api.get<{ governorates: GovernorateSummary[] }>(
    REGION_ENDPOINTS.governorates,
    undefined,
    {
      skipSessionExpiry: true,
    },
  );
  return envelope.data.governorates;
}

export async function getGovernorate(slug: string): Promise<GovernorateDetail> {
  const envelope = await api.get<{ governorate: GovernorateDetail }>(
    REGION_ENDPOINTS.governorate(slug),
    undefined,
    {
      skipSessionExpiry: true,
    },
  );
  return envelope.data.governorate;
}

// ---------------------------------------------------------------------- System Administrator (note 9)
export interface GovernorateTextInput {
  summary?: string;
  article?: string;
  summary_en?: string;
  article_en?: string;
  landmarks?: Landmark[];
  landmarks_en?: Landmark[];
}

/** A region's description; a changed Arabic text is translated again unless its English is sent. */
export async function updateRegion(
  slug: string,
  input: { description?: string; description_en?: string },
): Promise<Region> {
  return (await api.patch<{ region: Region }>(REGION_ENDPOINTS.region(slug), input)).data.region;
}

/** The governorate's texts; a changed Arabic text is translated again unless its English is sent. */
export async function updateGovernorate(
  slug: string,
  input: GovernorateTextInput,
): Promise<GovernorateDetail> {
  return (await api.patch<{ governorate: GovernorateDetail }>(REGION_ENDPOINTS.governorate(slug), input)).data
    .governorate;
}

/** A new photo with its credit (author, licence and source are required). */
export async function uploadGovernorateImage(
  slug: string,
  file: File,
  credit: { image_author: string; image_license: string; image_source_url: string; image_alt?: string },
): Promise<GovernorateDetail> {
  const body = new FormData();
  body.append("image", file);
  for (const [key, value] of Object.entries(credit)) if (value) body.append(key, value);
  return (
    await api.put<{ governorate: GovernorateDetail }>(`${REGION_ENDPOINTS.governorate(slug)}image/`, body)
  ).data.governorate;
}

export interface FeaturedRow {
  id: number;
  name: string;
  name_en?: string;
  featured_order: number | null;
}

export async function getFeaturedDepartments(): Promise<FeaturedRow[]> {
  return (await api.get<{ departments: FeaturedRow[] }>("/departments/featured/")).data.departments;
}

/** 0 – 3 active departments; their order is the order on the landing page. */
export async function setFeaturedDepartments(ids: number[]): Promise<FeaturedRow[]> {
  return (await api.put<{ departments: FeaturedRow[] }>("/departments/featured/", { department_ids: ids }))
    .data.departments;
}
