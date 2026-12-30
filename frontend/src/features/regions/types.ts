// Governorates and regions (the eagle's feathers). Kept here until the backend contract is generated
// into api/schema.d.ts; the field names follow apps/regions on the server.

export type Wing = "RIGHT" | "LEFT";

export interface RegionRef {
  slug: string;
  name: string;
}

export interface GovernorateSummary {
  slug: string;
  name: string;
  region: RegionRef;
  /** The side as the viewer sees the emblem. */
  wing: Wing;
  /** 1 = the feather nearest the body, 7 = the wing tip. */
  feather_order: number;
  summary: string;
  /** English, translated when the Arabic was written (apps/translation). */
  summary_en?: string;
  image_url: string | null;
  image_author: string;
  image_license: string;
  image_source_url: string;
  image_alt: string;
  image_alt_en?: string;
}

export interface Landmark {
  name: string;
  description: string;
}

export interface GovernorateDetail extends GovernorateSummary {
  article: string;
  landmarks: Landmark[];
  article_en?: string;
  /** Same order as `landmarks`. */
  landmarks_en?: Landmark[];
  previous: RegionRef | null;
  next: RegionRef | null;
}

export interface Region {
  slug: string;
  name: string;
  description: string;
  description_en?: string;
  /** 1 – 5: the tail feathers from the viewer's left to right. */
  order: number;
  governorates: string[];
}
