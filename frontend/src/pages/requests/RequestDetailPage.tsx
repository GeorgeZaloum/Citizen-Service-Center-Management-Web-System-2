import AttachFileRounded from "@mui/icons-material/AttachFileOutlined";
import CancelRounded from "@mui/icons-material/CancelOutlined";
import DownloadRounded from "@mui/icons-material/DownloadOutlined";
import NoteAddRounded from "@mui/icons-material/NoteAddOutlined";
import OpenInNewRounded from "@mui/icons-material/OpenInNewOutlined";
import PersonAddAltRounded from "@mui/icons-material/PersonAddAltOutlined";
import PanToolAltRounded from "@mui/icons-material/PanToolAltOutlined";
import TaskAltRounded from "@mui/icons-material/TaskAltOutlined";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Chip from "@mui/material/Chip";
import Divider from "@mui/material/Divider";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";

import type { RequestStatus, ServiceRequestDetail } from "@/api/contracts";
import { ErrorState } from "@/components/common/ErrorState";
import { InfoList } from "@/components/common/InfoList";
import { PageHeader } from "@/components/common/PageHeader";
import { SecureImage } from "@/components/common/SecureImage";
import { PaymentStateChip, RequestStatusChip } from "@/components/services/StatusChips";
import { fetchRequestAttachment, fetchResultDocument } from "@/features/requests/api";
import { useAddNote, useRequest, useTakeRequest } from "@/features/requests/hooks";
import { errorMessage } from "@/lib/error-messages";
import { formatDate, formatDateTime, formatNumber } from "@/lib/format";
import { openProtected } from "@/lib/open-file";
import { toast } from "@/lib/toast";
import { tx } from "@/lib/data-text";

import { CompleteDialog, ReassignDialog, RejectDialog, RequestDocumentsDialog } from "./RequestDialogs";
import type { RequestsScope } from "./RequestsListPage";
import { DETAIL_COLUMNS, SIDE_STICKY } from "@/components/common/detail-layout";
import { EagleLoader } from "@/components/eagle/EagleLoader";

const NOTE_MAX = 1000;

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <Card>
      <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
        <Typography variant="h6" component="h2">
          {title}
        </Typography>
        {hint && (
          <Typography variant="body2" color="text.secondary">
            {hint}
          </Typography>
        )}
        <Box sx={{ mt: 2 }}>{children}</Box>
      </CardContent>
    </Card>
  );
}

/**
 * UC-29 review, with taking the request (UC-45), the decisions of UC-30 – UC-32 and the notes of UC-33;
 * following and reassigning for the Department Manager (UC-46, UC-47), viewing for the administrator (UC-48).
 */
export default function RequestDetailPage({ scope }: { scope: RequestsScope }) {
  const { t } = useTranslation("services");
  const requestId = Number(useParams().requestId);
  const request = useRequest(requestId);

  if (request.isError) {
    return (
      <>
        <PageHeader
          title={t("requests.listTitle")}
          breadcrumbs={[{ label: t("nav.requests"), to: `/${scope}/requests` }]}
        />
        <ErrorState error={request.error} onRetry={() => void request.refetch()} />
      </>
    );
  }
  if (!request.data) {
    return (
      <Box sx={{ py: 10, display: "grid", placeItems: "center" }}>
        <EagleLoader size={88} />
      </Box>
    );
  }
  return <RequestView request={request.data} scope={scope} />;
}

function RequestView({ request, scope }: { request: ServiceRequestDetail; scope: RequestsScope }) {
  const { t } = useTranslation("services");
  const { t: tu } = useTranslation("ui");
  const { t: tr } = useTranslation("requests");
  const { t: tn } = useTranslation("notifications");
  const take = useTakeRequest(request.id);
  const [dialog, setDialog] = useState<"documents" | "reject" | "complete" | "reassign" | null>(null);
  const decisions = request.decisions;
  const status = request.status ?? "NEW";
  const isFinal = ["COMPLETED", "REJECTED", "CANCELLED"].includes(status);
  const paymentSettled = ["NOT_REQUIRED", "PAID"].includes(request.payment_state);

  return (
    <>
      <PageHeader
        title={t("requests.detailTitle", { reference: request.reference_number })}
        description={
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.5, flexWrap: "wrap" }}>
            <RequestStatusChip status={status} />
            <Typography variant="body2" color="text.secondary">
              {tx(request, "service_name")} ·{" "}
              {t("requests.versionNote", { version: request.service_version })}
            </Typography>
          </Stack>
        }
        breadcrumbs={[
          { label: t("nav.requests"), to: `/${scope}/requests` },
          { label: request.reference_number ?? "" },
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
          {(request.rejection_reason || request.has_result_document || request.appointment_at) && (
            <Section title={t("requests.result")}>
              {request.rejection_reason && (
                <Alert
                  severity="error"
                  sx={{ mb: request.has_result_document || request.appointment_at ? 2 : 0 }}
                >
                  <strong>{t("requests.rejectionReason")}:</strong> {request.rejection_reason}
                </Alert>
              )}
              {request.has_result_document && (
                <Button
                  variant="outlined"
                  startIcon={<DownloadRounded />}
                  onClick={() =>
                    void openProtected(() => fetchResultDocument(request.id), t("requests.fileError"))
                  }
                >
                  {t("requests.downloadResult")}
                </Button>
              )}
              {request.appointment_at && (
                <InfoList
                  items={[
                    { label: t("requests.appointment"), value: formatDateTime(request.appointment_at) },
                    { label: t("requests.appointmentNotes"), value: request.appointment_notes || "—" },
                  ]}
                />
              )}
            </Section>
          )}

          <Section title={t("requests.formAnswers")}>
            {request.form_answers.length ? (
              <InfoList
                items={request.form_answers.map((answer) => ({
                  label: tx(answer, "label"),
                  value:
                    answer.value === null || answer.value === ""
                      ? "—"
                      : answer.field_type === "DATE"
                        ? formatDate(String(answer.value))
                        : String(answer.value),
                }))}
              />
            ) : (
              <Typography color="text.secondary">{t("requests.noAnswers")}</Typography>
            )}
          </Section>

          <Section title={t("requests.attachments")}>
            {request.attachments.length ? (
              <List disablePadding>
                {request.attachments.map((attachment) => (
                  <ListItem
                    key={attachment.id}
                    disableGutters
                    secondaryAction={
                      <Button
                        size="small"
                        endIcon={<OpenInNewRounded fontSize="small" />}
                        onClick={() =>
                          void openProtected(
                            () => fetchRequestAttachment(request.id, attachment.id),
                            t("requests.fileError"),
                          )
                        }
                      >
                        {t("requests.open")}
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
              <Typography color="text.secondary">{t("requests.noAttachments")}</Typography>
            )}
          </Section>

          {request.document_requests.length > 0 && (
            <Section title={t("requests.documentRequests")}>
              <Stack spacing={2} divider={<Divider flexItem />}>
                {request.document_requests.map((documentRequest) => (
                  <Box key={documentRequest.id}>
                    <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
                      <Typography variant="body2" color="text.secondary">
                        {formatDateTime(documentRequest.created_at)}
                      </Typography>
                      <Chip
                        size="small"
                        color={documentRequest.fulfilled_at ? "success" : "warning"}
                        label={t(documentRequest.fulfilled_at ? "requests.fulfilled" : "requests.pending")}
                      />
                    </Stack>
                    <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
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

          <NotesSection request={request} canAdd={scope === "employee"} />
        </Stack>

        <Stack spacing={3} sx={SIDE_STICKY}>
          <Section title={t("requests.decisions")}>
            {request.actions.includes("TAKE") && (
              <Stack spacing={1.5} alignItems="flex-start">
                <Typography color="text.secondary">{tn("assign.takeHint")}</Typography>
                <Button
                  variant="contained"
                  startIcon={<PanToolAltRounded />}
                  disabled={take.isPending}
                  onClick={() =>
                    take.mutate(undefined, {
                      onSuccess: () => toast.success(tn("assign.taken")),
                      onError: (error) => toast.error(errorMessage(error)),
                    })
                  }
                >
                  {tn("assign.take")}
                </Button>
              </Stack>
            )}
            {request.actions.includes("REASSIGN") && (
              <Stack spacing={1.5} alignItems="flex-start">
                <Typography color="text.secondary">{tn("assign.viewOnly")}</Typography>
                <Button
                  variant="contained"
                  startIcon={<PersonAddAltRounded />}
                  onClick={() => setDialog("reassign")}
                >
                  {tn("assign.reassign")}
                </Button>
              </Stack>
            )}
            {scope === "employee" && !isFinal && !paymentSettled && !request.assigned_to && (
              <Alert severity="warning">{tn("assign.unpaidHint")}</Alert>
            )}
            {!request.actions.length &&
              !(scope === "employee" && !request.assigned_to && !isFinal) &&
              (decisions.length ? (
                <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
                  {decisions.includes("COMPLETE") && (
                    <Button
                      variant="contained"
                      startIcon={<TaskAltRounded />}
                      onClick={() => setDialog("complete")}
                    >
                      {t("requests.complete")}
                    </Button>
                  )}
                  {decisions.includes("REQUEST_DOCUMENTS") && (
                    <Button
                      variant="outlined"
                      startIcon={<NoteAddRounded />}
                      onClick={() => setDialog("documents")}
                    >
                      {t("requests.requestDocuments")}
                    </Button>
                  )}
                  {decisions.includes("REJECT") && (
                    <Button
                      variant="outlined"
                      color="error"
                      startIcon={<CancelRounded />}
                      onClick={() => setDialog("reject")}
                    >
                      {t("requests.reject")}
                    </Button>
                  )}
                </Stack>
              ) : (
                <Typography color="text.secondary">
                  {isFinal
                    ? t("requests.finalNote")
                    : scope === "employee"
                      ? t("requests.notAssignedNote")
                      : tn("assign.viewOnly")}
                </Typography>
              ))}
            {/* FR-PAY-03: the server offers only the rejection until the payment is confirmed. */}
            {decisions.length > 0 && !paymentSettled && (
              <Alert severity="warning" sx={{ mt: 2 }}>
                {tr("staff.rejectOnlyNote")}
              </Alert>
            )}
          </Section>
          <Section title={t("requests.applicant")}>
            <InfoList
              columns={1}
              items={[
                { label: t("requests.citizen"), value: request.applicant.full_name },
                {
                  label: tu("fields.national_id"),
                  value: <span dir="ltr">{request.applicant.national_id}</span>,
                },
                { label: tu("fields.phone"), value: <span dir="ltr">{request.applicant.phone}</span> },
                { label: tu("fields.email"), value: <span dir="ltr">{request.applicant.email}</span> },
                { label: t("requests.submittedAt"), value: formatDateTime(request.submitted_at) },
                { label: tn("assign.dueDate"), value: formatDate(request.due_at) },
                {
                  label: t("requests.assignedTo"),
                  value: request.assigned_to?.full_name ?? t("requests.unassigned"),
                },
              ]}
            />
          </Section>
          <Section title={tr("staff.payment")}>
            <InfoList
              columns={1}
              items={[
                {
                  label: tr("staff.amount"),
                  value: tr("money", { amount: formatNumber(request.amount_due) }),
                },
                { label: tr("staff.state"), value: <PaymentStateChip state={request.payment_state} /> },
              ]}
            />
          </Section>
          {request.identity_document_sides.length > 0 && (
            <Section title={t("requests.idCard")}>
              <Stack spacing={2}>
                {request.identity_document_sides
                  .slice()
                  .sort((a, b) => (a === b ? 0 : a === "FRONT" ? -1 : 1))
                  .map((side) => (
                    <SecureImage key={side} requestId={request.id} side={side} />
                  ))}
              </Stack>
            </Section>
          )}
          <Section title={t("requests.history")}>
            <Stack spacing={1.5}>
              {request.status_history.map((change, index) => (
                <Box key={index} sx={{ borderInlineStart: 3, borderColor: "primary.light", pl: 1.5 }}>
                  <RequestStatusChip status={change.to_status as RequestStatus} size="small" />
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                    {formatDateTime(change.created_at)}
                    {change.changed_by &&
                      ` · ${t("requests.historyBy", { name: change.changed_by.full_name })}`}
                  </Typography>
                  {change.note && <Typography variant="body2">{change.note}</Typography>}
                </Box>
              ))}
            </Stack>
          </Section>
        </Stack>
      </Box>

      <RequestDocumentsDialog
        request={request}
        open={dialog === "documents"}
        onClose={() => setDialog(null)}
      />
      <RejectDialog request={request} open={dialog === "reject"} onClose={() => setDialog(null)} />
      <CompleteDialog request={request} open={dialog === "complete"} onClose={() => setDialog(null)} />
      <ReassignDialog request={request} open={dialog === "reassign"} onClose={() => setDialog(null)} />
    </>
  );
}

/** UC-33: any employee of the department may add a note; notes are final and never shown to the citizen. */
function NotesSection({ request, canAdd }: { request: ServiceRequestDetail; canAdd: boolean }) {
  const { t } = useTranslation("services");
  const addNote = useAddNote(request.id);
  const [text, setText] = useState("");
  const [error, setError] = useState("");

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = text.trim();
    if (!value || value.length > NOTE_MAX) {
      setError(t("requests.noteInvalid"));
      return;
    }
    addNote.mutate(value, {
      onSuccess: () => {
        setText("");
        setError("");
        toast.success(t("requests.noteAdded"));
      },
      onError: (failure) => toast.error(errorMessage(failure)),
    });
  };

  return (
    <Section title={t("requests.notes")} hint={t("requests.notesHint")}>
      {canAdd && (
        <Box component="form" noValidate onSubmit={submit} sx={{ mb: 2.5 }}>
          <TextField
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={t("requests.notePlaceholder")}
            error={!!error}
            helperText={error || t("requests.noteLength", { count: text.trim().length })}
            multiline
            minRows={2}
            fullWidth
            slotProps={{ htmlInput: { "aria-label": t("requests.addNote") } }}
          />
          <Box sx={{ display: "flex", justifyContent: "flex-end", mt: 1 }}>
            <Button type="submit" variant="contained" disabled={addNote.isPending}>
              {t("requests.addNote")}
            </Button>
          </Box>
        </Box>
      )}
      {request.internal_notes.length ? (
        <Stack spacing={1.5} divider={<Divider flexItem />}>
          {request.internal_notes.map((note) => (
            <Box key={note.id}>
              <Typography variant="body2" fontWeight={600}>
                {note.author.full_name}{" "}
                <Typography component="span" variant="body2" color="text.secondary">
                  · {formatDateTime(note.created_at)}
                </Typography>
              </Typography>
              <Typography sx={{ whiteSpace: "pre-line" }}>{note.text}</Typography>
            </Box>
          ))}
        </Stack>
      ) : (
        <Typography color="text.secondary">{t("requests.noNotes")}</Typography>
      )}
    </Section>
  );
}
