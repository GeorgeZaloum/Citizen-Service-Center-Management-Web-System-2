import AttachFileRounded from "@mui/icons-material/AttachFileOutlined";
import DownloadRounded from "@mui/icons-material/DownloadOutlined";
import LockRounded from "@mui/icons-material/LockOutlined";
import OpenInNewRounded from "@mui/icons-material/OpenInNewOutlined";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";

import type { ArchivedRequestDetail } from "@/api/contracts";
import { ErrorState } from "@/components/common/ErrorState";
import { InfoList } from "@/components/common/InfoList";
import { PageHeader } from "@/components/common/PageHeader";
import { PaymentStateChip, RequestStatusChip } from "@/components/services/StatusChips";
import { useArchiveEntry } from "@/features/archive/hooks";
import { answerText, useMoney } from "@/features/my-requests/format";
import { fetchRequestAttachment, fetchResultDocument } from "@/features/requests/api";
import { formatDateTime } from "@/lib/format";
import { openProtected } from "@/lib/open-file";
import { tx } from "@/lib/data-text";

import { PageLoader, Section } from "../my-requests/RequestParts";
import { ARCHIVE_BASE, type ArchiveScope } from "./scope";
import { DETAIL_COLUMNS, SIDE_STICKY } from "@/components/common/detail-layout";

/** FR-ARC-01, FR-ARC-03: the frozen record; files open through the request's endpoints, which log each access. */
export default function ArchiveDetailPage({ scope }: { scope: ArchiveScope }) {
  const { t } = useTranslation("requests");
  const entryId = Number(useParams().entryId);
  const entry = useArchiveEntry(entryId);

  if (entry.isError) {
    return (
      <>
        <PageHeader
          title={t("archive.title")}
          breadcrumbs={[{ label: t("nav.archive"), to: ARCHIVE_BASE[scope] }]}
        />
        <ErrorState error={entry.error} onRetry={() => void entry.refetch()} />
      </>
    );
  }
  if (!entry.data) return <PageLoader />;
  return <ArchiveView entry={entry.data} scope={scope} />;
}

function ArchiveView({ entry, scope }: { entry: ArchivedRequestDetail; scope: ArchiveScope }) {
  const { t } = useTranslation("requests");
  const { t: ts } = useTranslation("services");
  const money = useMoney();
  const { record } = entry;
  const { decision } = record;
  const fileError = t("files.openError");

  return (
    <>
      <PageHeader
        title={t("archive.detailTitle", { reference: entry.reference_number })}
        description={
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.5, flexWrap: "wrap" }}>
            <RequestStatusChip status={entry.final_status} />
            <Typography variant="body2" color="text.secondary">
              {tx(entry, "service_name")} · {t("archive.version", { version: record.service_version })}
            </Typography>
          </Stack>
        }
        breadcrumbs={[
          { label: t("nav.archive"), to: ARCHIVE_BASE[scope] },
          { label: entry.reference_number },
        ]}
      />

      <Box
        sx={{
          display: "grid",
          gap: 3,
          gridTemplateColumns: DETAIL_COLUMNS,
          alignItems: "start",
        }}
      >
        <Stack spacing={3}>
          <Alert severity="info" icon={<LockRounded />}>
            {t("archive.frozenNote")}
          </Alert>

          <Section title={t("archive.decision")}>
            <Stack spacing={2}>
              {decision.rejection_reason && (
                <Alert severity="error">
                  <strong>{ts("requests.rejectionReason")}:</strong> {decision.rejection_reason}
                </Alert>
              )}
              {decision.has_result_document && (
                <Box>
                  <Button
                    variant="outlined"
                    startIcon={<DownloadRounded />}
                    onClick={() => void openProtected(() => fetchResultDocument(entry.request_id), fileError)}
                  >
                    {ts("requests.downloadResult")}
                  </Button>
                </Box>
              )}
              <InfoList
                items={[
                  { label: t("archive.decidedBy"), value: decision.decided_by?.full_name ?? "—" },
                  { label: t("archive.closedAt"), value: formatDateTime(entry.closed_at) },
                  ...(decision.appointment_at
                    ? [
                        { label: ts("requests.appointment"), value: formatDateTime(decision.appointment_at) },
                        { label: ts("requests.appointmentNotes"), value: decision.appointment_notes || "—" },
                      ]
                    : []),
                ]}
              />
            </Stack>
          </Section>

          <Section title={t("archive.answers")}>
            {record.form_answers.length ? (
              <InfoList
                items={record.form_answers.map((answer) => ({
                  label: answer.label,
                  value: answerText(answer),
                }))}
              />
            ) : (
              <Typography color="text.secondary">{ts("requests.noAnswers")}</Typography>
            )}
          </Section>

          <Section title={t("archive.attachments")}>
            {record.attachments.length ? (
              <List disablePadding>
                {record.attachments.map((attachment) => (
                  <ListItem
                    key={attachment.id}
                    disableGutters
                    secondaryAction={
                      <Button
                        size="small"
                        endIcon={<OpenInNewRounded fontSize="small" />}
                        onClick={() =>
                          void openProtected(
                            () => fetchRequestAttachment(entry.request_id, attachment.id),
                            fileError,
                          )
                        }
                      >
                        {t("files.open")}
                      </Button>
                    }
                  >
                    <ListItemIcon sx={{ minWidth: 36 }}>
                      <AttachFileRounded fontSize="small" />
                    </ListItemIcon>
                    <ListItemText
                      primary={attachment.name}
                      secondary={formatDateTime(attachment.uploaded_at)}
                    />
                  </ListItem>
                ))}
              </List>
            ) : (
              <Typography color="text.secondary">{ts("requests.noAttachments")}</Typography>
            )}
          </Section>

          {record.document_requests.length > 0 && (
            <Section title={t("archive.documentRequests")}>
              <Stack spacing={2} divider={<Divider flexItem />}>
                {record.document_requests.map((documentRequest) => (
                  <Box key={documentRequest.created_at}>
                    <Typography variant="body2" color="text.secondary">
                      {formatDateTime(documentRequest.created_at)}
                    </Typography>
                    <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2.5 }}>
                      {documentRequest.items.map((item) => (
                        <li key={item.name}>
                          <strong>{item.name}</strong>
                          {item.description && ` — ${item.description}`}
                        </li>
                      ))}
                    </Box>
                    <Typography variant="body2" sx={{ mt: 1 }}>
                      {documentRequest.reason}
                    </Typography>
                  </Box>
                ))}
              </Stack>
            </Section>
          )}
        </Stack>

        <Stack spacing={3} sx={SIDE_STICKY}>
          <Section title={ts("requests.applicant")}>
            <InfoList
              columns={1}
              items={[
                { label: t("archive.citizen"), value: entry.citizen_name },
                {
                  label: t("archive.nationalId"),
                  value: <span dir="ltr">{entry.citizen_national_id || "—"}</span>,
                },
                { label: t("archive.department"), value: tx(entry, "department_name") },
                { label: t("archive.submittedAt"), value: formatDateTime(entry.submitted_at) },
                { label: t("archive.archivedAt"), value: formatDateTime(entry.archived_at) },
              ]}
            />
          </Section>
          <Section title={t("archive.payment")}>
            <InfoList
              columns={1}
              items={[
                { label: t("archive.amount"), value: money(record.payment.amount) },
                { label: t("payment.state"), value: <PaymentStateChip state={record.payment.state} /> },
              ]}
            />
          </Section>
        </Stack>
      </Box>
    </>
  );
}
