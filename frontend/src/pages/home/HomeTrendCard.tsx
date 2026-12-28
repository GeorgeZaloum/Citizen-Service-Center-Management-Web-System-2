import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Skeleton from "@mui/material/Skeleton";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";

import { ForwardArrow } from "@/components/common/ForwardArrow";
import { LineChart } from "@/components/charts/LineChart";
import { useTrends } from "@/features/reports/hooks";
import { formatNumber } from "@/lib/format";
import { chartPoints, useMetricLines } from "@/pages/reports/trends";

/** The home page of a manager or the administrator: the requests of the last 30 days at a glance. */
export function HomeTrendCard({ dashboardPath }: { dashboardPath: string }) {
  const { t } = useTranslation("feedback");
  const trends = useTrends({ interval: "day" });
  const lines = useMetricLines().requests;
  const data = trends.data;
  const weekTitle = (from: string, to: string) => t("trends.weekOf", { from, to });

  return (
    <Card sx={{ mt: 2 }}>
      <CardContent sx={{ p: { xs: 2, md: 2.5 } }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 2, mb: 1.5, flexWrap: "wrap" }}>
          <Box sx={{ flexGrow: 1 }}>
            <Typography variant="h6" component="h2">
              {t("trends.homeTitle")}
            </Typography>
            <Box sx={{ display: "flex", gap: 2.5, mt: 0.5, flexWrap: "wrap" }}>
              {lines.map((line) => (
                <Box key={line.key} sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                  <Box sx={{ width: 10, height: 10, borderRadius: "50%", bgcolor: line.color }} />
                  <Typography variant="body2" color="text.secondary">
                    {t(`trends.series.${line.key}`)}
                  </Typography>
                  <Typography variant="body2" fontWeight={700}>
                    {data ? formatNumber(data.totals[line.total] ?? 0) : "…"}
                  </Typography>
                </Box>
              ))}
            </Box>
          </Box>
          <Button component={RouterLink} to={dashboardPath} endIcon={<ForwardArrow />}>
            {t("trends.homeLink")}
          </Button>
        </Box>
        {data ? (
          <LineChart
            height={230}
            points={chartPoints(data, weekTitle)}
            series={lines.map((line, index) => ({
              key: line.key,
              name: t(`trends.series.${line.key}`),
              color: line.color,
              area: index === 0,
              values: data.points.map((point) => point[line.key] as number),
            }))}
            format={(value) => formatNumber(value)}
            integer
            ariaLabel={t("trends.homeTitle")}
            emptyText={t("dashboard.noData")}
          />
        ) : (
          <Skeleton variant="rounded" height={230} />
        )}
      </CardContent>
    </Card>
  );
}
