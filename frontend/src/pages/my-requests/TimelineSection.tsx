import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import CircularProgress from "@mui/material/CircularProgress";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";

import { RequestStatusChip } from "@/components/services/StatusChips";
import { useRequestTimeline } from "@/features/my-requests/hooks";
import { errorMessage } from "@/lib/error-messages";
import { formatDateTime } from "@/lib/format";

import { Section } from "./RequestParts";

/** UC-50: the stages of the request, without staff names or internal notes. */
export function TimelineSection({ requestId }: { requestId: number }) {
  const { t } = useTranslation("notifications");
  const timeline = useRequestTimeline(requestId);
  const stages = timeline.data?.stages ?? [];
  return (
    <Section title={t("timeline.title")}>
      {timeline.isPending ? (
        <Box role="status" sx={{ display: "grid", placeItems: "center", py: 2 }}>
          <CircularProgress size={24} />
        </Box>
      ) : timeline.isError ? (
        <Alert severity="error">{errorMessage(timeline.error)}</Alert>
      ) : (
        <Stack component="ol" spacing={1.5} sx={{ m: 0, p: 0, listStyle: "none" }}>
          {stages.map((stage, index) => {
            const current = index === stages.length - 1;
            return (
              <Box
                component="li"
                key={`${stage.status}-${stage.at}`}
                aria-current={current ? "step" : undefined}
                sx={{
                  borderInlineStart: current ? 4 : 2,
                  borderColor: current ? "primary.main" : "divider",
                  pl: 1.5,
                }}
              >
                <RequestStatusChip status={stage.status} size="small" />
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                  {formatDateTime(stage.at)}
                </Typography>
                {stage.note && <Typography variant="body2">{stage.note}</Typography>}
                {stage.items.length > 0 && (
                  <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
                    {stage.items.map((item) => (
                      <Typography component="li" variant="body2" key={item.name}>
                        {item.name}
                      </Typography>
                    ))}
                  </Box>
                )}
              </Box>
            );
          })}
        </Stack>
      )}
    </Section>
  );
}
