import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useParams } from "react-router-dom";

import type { ComplaintDetail } from "@/api/contracts";
import { ApiError } from "@/api/errors";
import { ErrorState } from "@/components/common/ErrorState";
import { InfoList } from "@/components/common/InfoList";
import { PageHeader } from "@/components/common/PageHeader";
import { RequestStatusChip } from "@/components/services/StatusChips";
import { useCloseComplaint, useOpenedComplaint } from "@/features/feedback/hooks";
import { errorMessage, fieldErrorMessages } from "@/lib/error-messages";
import { formatDateTime } from "@/lib/format";
import { toast } from "@/lib/toast";
import { PageLoader, Section } from "@/pages/my-requests/RequestParts";
import { AREA_BASE, type ReportScopeName } from "@/pages/reports/scope";
import { tx } from "@/lib/data-text";

import { ComplaintStatusChip } from "./ComplaintStatusChip";
import { DETAIL_COLUMNS, SIDE_STICKY } from "@/components/common/detail-layout";

/** UC-58 Handle Complaint (and UC-59 view only): opening an OPEN complaint routed here starts its review. */
export default function ComplaintDetailPage({ scope }: { scope: ReportScopeName }) {
  const { t } = useTranslation("feedback");
  const id = Number(useParams().complaintId);
  const complaint = useOpenedComplaint(id);
  const base = AREA_BASE[scope];
  const crumbs = [{ label: t("handle.title"), to: `${base}/complaints` }];

  if (complaint.isError) {
    return (
      <>
        <PageHeader title={t("handle.title")} breadcrumbs={crumbs} />
        <ErrorState error={complaint.error} onRetry={() => void complaint.refetch()} />
      </>
    );
  }
  if (!complaint.data) return <PageLoader />;
  const data = complaint.data;
  return (
    <>
      <PageHeader
        title={t("handle.detailTitle", { number: data.number })}
        description={
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.5, flexWrap: "wrap" }}>
            <ComplaintStatusChip status={data.status ?? "OPEN"} />
            <Typography variant="body2" color="text.secondary">
              {tx(data, "department_name")} · {formatDateTime(data.created_at)}
            </Typography>
          </Stack>
        }
        breadcrumbs={[...crumbs, { label: data.number ?? "" }]}
      />
      <Box
        sx={{
          display: "grid",
          gap: 3,
          gridTemplateColumns: DETAIL_COLUMNS,
        }}
      >
        <Stack spacing={3}>
          <Section title={t("handle.complaint")}>
            <Typography sx={{ whiteSpace: "pre-wrap", mb: 2 }}>{data.text}</Typography>
            <InfoList
              items={[
                { label: t("handle.citizen"), value: data.citizen_name },
                { label: t("handle.citizenPhone"), value: <span dir="ltr">{data.citizen_phone}</span> },
                {
                  label: t("handle.against"),
                  value:
                    data.subject_type === "EMPLOYEE"
                      ? (data.subject_name ?? t("staffSubject.EMPLOYEE"))
                      : t("handle.againstManager"),
                },
                { label: t("handle.level"), value: t(`level.${data.routed_to}`) },
              ]}
            />
          </Section>
          <ActionSection complaint={data} />
        </Stack>
        <Stack spacing={3} sx={SIDE_STICKY}>
          <RequestSection complaint={data} base={base} />
        </Stack>
      </Box>
    </>
  );
}

function ActionSection({ complaint }: { complaint: ComplaintDetail }) {
  const { t } = useTranslation("feedback");
  const close = useCloseComplaint(complaint.id);
  const [action, setAction] = useState("");
  const [fieldError, setFieldError] = useState<string>();

  if (complaint.status === "CLOSED") {
    return (
      <Section
        title={t("handle.actionTitle")}
        hint={t("handle.closedBy", {
          name: complaint.handled_by_name ?? "—",
          date: formatDateTime(complaint.closed_at),
        })}
      >
        <Typography sx={{ whiteSpace: "pre-wrap" }}>{complaint.action_taken}</Typography>
      </Section>
    );
  }
  if (!complaint.can_handle) {
    return <Alert severity="info">{t("handle.viewOnly")}</Alert>;
  }
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setFieldError(undefined);
    close.mutate(action, {
      onSuccess: () => toast.success(t("handle.closed")),
      onError: (error) => {
        if (error instanceof ApiError && error.hasFieldErrors)
          setFieldError(fieldErrorMessages(error).action);
        else toast.error(errorMessage(error));
      },
    });
  };
  return (
    <Section title={t("handle.actionTitle")}>
      <Box component="form" noValidate onSubmit={submit}>
        <TextField
          label={t("handle.actionLabel")}
          value={action}
          onChange={(event) => setAction(event.target.value)}
          multiline
          minRows={4}
          fullWidth
          required
          error={!!fieldError}
          helperText={fieldError ?? t("handle.actionHelp")}
          slotProps={{ htmlInput: { maxLength: 2000 } }}
        />
        <Button type="submit" variant="contained" sx={{ mt: 2 }} disabled={close.isPending}>
          {t("handle.close")}
        </Button>
      </Box>
    </Section>
  );
}

function RequestSection({ complaint, base }: { complaint: ComplaintDetail; base: string }) {
  const { t } = useTranslation("feedback");
  const { t: ts } = useTranslation("services");
  const request = complaint.request;
  return (
    <>
      <Card>
        <CardContent>
          <Typography variant="h6" component="h2" sx={{ mb: 1.5 }}>
            {t("handle.request")}
          </Typography>
          <InfoList
            columns={1}
            items={[
              {
                label: t("mine.request"),
                value: (
                  <Link component={RouterLink} to={`${base}/requests/${request.id}`} dir="ltr">
                    {request.reference_number}
                  </Link>
                ),
              },
              { label: t("period.service"), value: tx(request, "service_name") },
              {
                label: t("handle.requestStatus"),
                value: <RequestStatusChip status={request.status as never} size="small" />,
              },
              { label: t("handle.holder"), value: request.assigned_to_name ?? "—" },
            ]}
          />
        </CardContent>
      </Card>
      <Card>
        <CardContent>
          <Typography variant="h6" component="h2" sx={{ mb: 1.5 }}>
            {t("handle.rating")}
          </Typography>
          {request.rating ? (
            <InfoList
              columns={1}
              items={[
                {
                  label: t("handle.serviceScore"),
                  value: t("rating.outOf", { score: request.rating.service_score }),
                },
                {
                  label: t("handle.employeeScore"),
                  value: t("rating.outOf", { score: request.rating.employee_score }),
                },
                { label: t("handle.comment"), value: request.rating.comment || "—" },
              ]}
            />
          ) : (
            <Typography color="text.secondary">{t("handle.noRating")}</Typography>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardContent>
          <Typography variant="h6" component="h2" sx={{ mb: 1.5 }}>
            {t("handle.history")}
          </Typography>
          <Box component="ol" sx={{ m: 0, ps: 2.5, display: "grid", gap: 1.25 }}>
            {request.timeline.map((step, index) => (
              <li key={index}>
                <Typography fontWeight={600}>{ts(`requestStatus.${step.to_status}`)}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {formatDateTime(step.created_at)}
                  {step.changed_by_name ? ` · ${t("handle.by", { name: step.changed_by_name })}` : ""}
                </Typography>
                {step.note && <Typography variant="body2">{step.note}</Typography>}
              </li>
            ))}
          </Box>
        </CardContent>
      </Card>
    </>
  );
}
