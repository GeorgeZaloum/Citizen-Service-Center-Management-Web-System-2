import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { ErrorState } from "@/components/common/ErrorState";
import { BackArrow, ForwardArrow } from "@/components/common/ForwardArrow";
import { useCalendarMonth } from "@/features/center-settings/hooks";
import { tx } from "@/lib/data-text";
import { formatDate, formatNumber, formatTime, localized } from "@/lib/format";

// Soft fills with the strong text of the same family, in both modes (AA), and a coloured rim.
const KIND_STYLE: Record<string, { bg: string; fg: string; border: string }> = {
  WORKING: { bg: "background.paper", fg: "text.primary", border: "divider" },
  WEEKEND: { bg: "surface.sunken", fg: "text.secondary", border: "divider" },
  HOLIDAY: { bg: "tone.errorSoft", fg: "error.main", border: "error.main" },
  EXTRA_WORKDAY: { bg: "tone.successSoft", fg: "success.main", border: "success.main" },
};
const todayIso = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};
const monthName = localized("date", { month: "long", year: "numeric" });

/**
 * A month of the center's working calendar (UC-68, UC-86): working days with their hours, weekly days
 * off, holidays and exceptional working days. The administrator's page and the public service page share it.
 */
export function MonthCalendar() {
  const { t } = useTranslation("admin");
  const today = new Date();
  const [cursor, setCursor] = useState({ year: today.getFullYear(), month: today.getMonth() + 1 });
  const month = useCalendarMonth(cursor.year, cursor.month);

  const shift = (offset: number) =>
    setCursor(({ year, month: m }) => {
      const date = new Date(year, m - 1 + offset, 1);
      return { year: date.getFullYear(), month: date.getMonth() + 1 };
    });

  const weekdays = t("calendar.weekdays", { returnObjects: true }) as string[];
  const firstWeekday = month.data ? month.data.days[0].weekday : 0;

  return (
    <>
      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 2 }}>
        <IconButton aria-label={t("calendar.previous")} onClick={() => shift(-1)}>
          <BackArrow />
        </IconButton>
        <Box sx={{ textAlign: "center" }}>
          <Typography variant="h6" component="h2">
            {monthName.format(new Date(cursor.year, cursor.month - 1, 1))}
          </Typography>
          {month.data && (
            <Typography variant="body2" color="text.secondary">
              {t("calendar.workingDays", { count: month.data.working_days })} ·{" "}
              {t("calendar.hours", {
                start: formatTime(month.data.work_start),
                end: formatTime(month.data.work_end),
              })}
            </Typography>
          )}
        </Box>
        <IconButton aria-label={t("calendar.next")} onClick={() => shift(1)}>
          <ForwardArrow />
        </IconButton>
      </Stack>
      {month.isError ? (
        <ErrorState onRetry={() => void month.refetch()} />
      ) : !month.data ? (
        <Skeleton variant="rounded" height={320} />
      ) : (
        <Box
          role="grid"
          aria-label={monthName.format(new Date(cursor.year, cursor.month - 1, 1))}
          sx={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 0.75 }}
        >
          {weekdays.map((day) => (
            <Typography
              key={day}
              variant="caption"
              color="text.secondary"
              sx={{ textAlign: "center", fontWeight: 600 }}
            >
              {day}
            </Typography>
          ))}
          {Array.from({ length: firstWeekday }, (_, index) => (
            <Box key={`blank-${index}`} />
          ))}
          {month.data.days.map((day) => {
            const style = KIND_STYLE[day.kind] ?? KIND_STYLE.WORKING;
            const names = day.entries.map((entry) => tx(entry)).filter(Boolean);
            return (
              <Tooltip key={day.date} title={[t(`calendar.kind.${day.kind}`), ...names].join(" · ")}>
                <Box
                  role="gridcell"
                  aria-label={`${formatDate(day.date)}: ${[t(`calendar.kind.${day.kind}`), ...names].join(", ")}`}
                  sx={{
                    minHeight: { xs: 44, sm: 64 },
                    p: 0.75,
                    borderRadius: 0.8,
                    border: 1,
                    borderColor: style.border,
                    bgcolor: style.bg,
                    // Today: a gold ring, as the active item in the sidebar.
                    ...(day.date === todayIso() && {
                      outline: "2px solid",
                      outlineColor: "gold.main",
                      outlineOffset: 1,
                    }),
                    color: style.fg,
                    overflow: "hidden",
                  }}
                >
                  <Typography fontWeight={700} fontSize="0.9rem">
                    {formatNumber(Number(day.date.slice(8, 10)))}
                  </Typography>
                  {names[0] && (
                    <Typography
                      sx={{
                        display: { xs: "none", sm: "block" },
                        fontSize: "0.68rem",
                        lineHeight: 1.2,
                      }}
                      noWrap
                    >
                      {names[0]}
                    </Typography>
                  )}
                </Box>
              </Tooltip>
            );
          })}
        </Box>
      )}
      <Stack direction="row" spacing={1} sx={{ mt: 2, flexWrap: "wrap", rowGap: 1 }}>
        {Object.keys(KIND_STYLE).map((kind) => (
          <Chip
            key={kind}
            size="small"
            label={t(`calendar.kind.${kind}`)}
            sx={{
              bgcolor: KIND_STYLE[kind].bg,
              color: KIND_STYLE[kind].fg,
              border: 1,
              borderColor: KIND_STYLE[kind].border,
            }}
          />
        ))}
      </Stack>
    </>
  );
}
