import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useSearchParams } from "react-router-dom";

import type { TrackedRequest } from "@/api/contracts";
import { InfoList } from "@/components/common/InfoList";
import { PageHeader } from "@/components/common/PageHeader";
import { PaymentStateChip, RequestStatusChip } from "@/components/services/StatusChips";
import { useTrackRequest } from "@/features/my-requests/hooks";
import { errorMessage } from "@/lib/error-messages";
import { formatDate, formatDateTime } from "@/lib/format";
import { tx } from "@/lib/data-text";

const REFERENCE = /^REQ-\d{4}-\d{6,}$/;

/** UC-49 Track Request by Reference Number. */
export default function TrackRequestPage() {
  const { t } = useTranslation("notifications");
  const track = useTrackRequest();
  // The landing page's "track your request" form passes the number in the address.
  const [searchParams] = useSearchParams();
  const [number, setNumber] = useState(searchParams.get("reference") ?? "");
  const [formatError, setFormatError] = useState("");

  useEffect(() => {
    const value = (searchParams.get("reference") ?? "").trim().toUpperCase();
    if (REFERENCE.test(value)) track.mutate(value);
    // Only for the number the page was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = number.trim().toUpperCase();
    track.reset();
    if (!REFERENCE.test(value)) {
      setFormatError(t("track.invalid"));
      return;
    }
    setFormatError("");
    track.mutate(value);
  };

  return (
    <>
      <PageHeader title={t("track.title")} description={t("track.subtitle")} />
      <Card sx={{ maxWidth: 720 }}>
        <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
          <Stack
            component="form"
            noValidate
            onSubmit={submit}
            direction={{ xs: "column", sm: "row" }}
            spacing={1.5}
          >
            <TextField
              label={t("track.reference")}
              placeholder="REQ-2026-000123"
              value={number}
              onChange={(event) => setNumber(event.target.value)}
              error={!!formatError}
              helperText={formatError || t("track.format")}
              fullWidth
              slotProps={{ htmlInput: { dir: "ltr" } }}
            />
            <Box>
              <Button
                type="submit"
                variant="contained"
                disabled={track.isPending}
                sx={{ whiteSpace: "nowrap", mt: 0.5 }}
              >
                {t("track.submit")}
              </Button>
            </Box>
          </Stack>
          {track.isError && (
            <Alert severity="warning" sx={{ mt: 2 }}>
              {errorMessage(track.error)}
            </Alert>
          )}
          {track.data && <TrackingResult request={track.data} />}
        </CardContent>
      </Card>
    </>
  );
}

function TrackingResult({ request }: { request: TrackedRequest }) {
  const { t } = useTranslation("notifications");
  const required = [
    request.actions.includes("PAY") && t("track.mustPay"),
    request.actions.includes("PROVIDE_DOCUMENTS") && t("track.mustProvide"),
  ].filter(Boolean) as string[];
  return (
    <Box sx={{ mt: 3 }}>
      <InfoList
        columns={1}
        items={[
          { label: t("reference"), value: <span dir="ltr">{request.reference_number}</span> },
          { label: t("service"), value: tx(request, "service_name") },
          { label: t("status"), value: <RequestStatusChip status={request.status ?? "NEW"} /> },
          { label: t("track.payment"), value: <PaymentStateChip state={request.payment_state} /> },
          { label: t("track.submittedAt"), value: formatDateTime(request.submitted_at) },
          { label: t("dueDate"), value: formatDate(request.due_at) },
        ]}
      />
      {required.map((text) => (
        <Alert key={text} severity="warning" sx={{ mt: 2 }}>
          {text}
        </Alert>
      ))}
      <Button component={RouterLink} to={`/citizen/requests/${request.id}`} variant="outlined" sx={{ mt: 2 }}>
        {t("openRequest")}
      </Button>
    </Box>
  );
}
