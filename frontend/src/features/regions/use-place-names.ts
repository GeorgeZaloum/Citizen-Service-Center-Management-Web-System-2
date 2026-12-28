import { useTranslation } from "react-i18next";

/**
 * Governorate and region names in the page's language. The server sends them in Arabic; English
 * names live in the translations (landing: governorates.names / regionNames), keyed by slug.
 */
export function usePlaceNames() {
  const { t } = useTranslation("landing");
  return {
    governorate: (slug: string, arabic: string) => t(`governorates.names.${slug}`, { defaultValue: arabic }),
    region: (slug: string, arabic: string) =>
      t(`governorates.regionNames.${slug}`, { defaultValue: arabic.replace("الإقليم ", "") }),
  };
}
