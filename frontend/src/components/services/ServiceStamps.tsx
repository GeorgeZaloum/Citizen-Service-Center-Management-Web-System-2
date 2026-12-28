import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";

import type { ServiceStamp } from "@/api/contracts";
import { tx } from "@/lib/data-text";
import { formatNumber } from "@/lib/format";

import { StampImage } from "./StampImage";

/** The stamps a service requires, each with its picture, count and amount, then the total cost. */
export function ServiceStamps({ stamps, fee }: { stamps: ServiceStamp[]; fee: number }) {
  const { t } = useTranslation("services");
  const stampsTotal = stamps.reduce((sum, stamp) => sum + stamp.total, 0);
  return (
    <Box>
      <Typography variant="h6" component="h2" gutterBottom>
        {t("stamps.title")}
      </Typography>
      {stamps.length ? (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, mb: 2 }}>
          {stamps.map((stamp) => (
            <Box key={stamp.code} sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
              <StampImage
                code={stamp.code}
                name={tx(stamp)}
                price={stamp.unit_price}
                width={56}
                imageUrl={stamp.image_url}
                color={stamp.color}
                emblem={stamp.emblem}
              />
              <Box>
                <Typography fontWeight={600}>
                  {t("stamps.count", { count: stamp.quantity, name: tx(stamp) })}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {t("money.amount", { amount: formatNumber(stamp.total) })}
                </Typography>
              </Box>
            </Box>
          ))}
        </Box>
      ) : (
        <Typography color="text.secondary" sx={{ mb: 2 }}>
          {t("stamps.none")}
        </Typography>
      )}
      <Box sx={{ display: "grid", gridTemplateColumns: "1fr auto", rowGap: 0.5, maxWidth: 360 }}>
        <Typography color="text.secondary">{t("stamps.feeLine")}</Typography>
        <Typography>{t("money.amount", { amount: formatNumber(fee) })}</Typography>
        <Typography color="text.secondary">{t("stamps.stampsLine")}</Typography>
        <Typography>{t("money.amount", { amount: formatNumber(stampsTotal) })}</Typography>
        <Typography fontWeight={700}>{t("stamps.totalLine")}</Typography>
        <Typography fontWeight={700}>
          {t("money.amount", { amount: formatNumber(fee + stampsTotal) })}
        </Typography>
      </Box>
    </Box>
  );
}
