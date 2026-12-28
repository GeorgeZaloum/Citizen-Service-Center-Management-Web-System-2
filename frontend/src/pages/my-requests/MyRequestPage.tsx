import CancelRounded from "@mui/icons-material/CancelOutlined";
import DownloadRounded from "@mui/icons-material/DownloadOutlined";
import PaymentRounded from "@mui/icons-material/PaymentOutlined";
import ReceiptLongRounded from "@mui/icons-material/ReceiptLongOutlined";
import ReportProblemRounded from "@mui/icons-material/ReportProblemOutlined";
import SendRounded from "@mui/icons-material/SendOutlined";
import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Divider from "@mui/material/Divider";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useParams, useSearchParams } from "react-router-dom";

import type { CitizenDocumentRequest, CitizenRequestDetail } from "@/api/contracts";
import { ApiError } from "@/api/errors";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { ErrorState } from "@/components/common/ErrorState";
import { InfoList } from "@/components/common/InfoList";
import { PageHeader } from "@/components/common/PageHeader";
import { PaymentStateChip, RequestStatusChip } from "@/components/services/StatusChips";
import { fetchMyAttachment, fetchMyResultDocument } from "@/features/my-requests/api";
import { REQUESTED_DOCUMENT_MAX_MB, REQUESTED_DOCUMENT_TYPES } from "@/features/my-requests/files";
import { useMoney } from "@/features/my-requests/format";
import {
  useCancelRequest,
  useMyRequest,
  useProvideDocuments,
  useUploadRequestedDocument,
} from "@/features/my-requests/hooks";
import { useStartCheckout } from "@/features/payments/hooks";
import { errorMessage, fieldErrorMessages, translateServerMessage } from "@/lib/error-messages";
import { formatDateTime } from "@/lib/format";
import { openProtected } from "@/lib/open-file";
import { toast } from "@/lib/toast";
import { tx } from "@/lib/data-text";

import { DraftForm } from "./DraftForm";
import { ComplaintDialog, RatingSection } from "./FeedbackParts";
import { AnswersList, FileSlot, PageLoader, Section } from "./RequestParts";
import { TimelineSection } from "./TimelineSection";
import { DETAIL_COLUMNS, SIDE_STICKY } from "@/components/common/detail-layout";

/** How long the page waits for the gateway's notification after the citizen comes back. */
const POLL_MS = 2_000;
const WAIT_MS = 60_000;

/**
 * The citizen's request: a draft opens the form (FR-REQ-06); a submitted request shows its status,
 * its payment (FR-PAY-01 – 05), the documents the employee asked for (FR-REQ-08), the cancellation
 * (FR-REQ-09) and the outcome. The gateway sends the citizen back here with `?payment=success|cancelled`.
 */
export default function MyRequestPage() {
  const { t } = useTranslation("requests");
  const requestId = Number(useParams().requestId);
  const [params] = useSearchParams();
  const returned = params.get("payment");
  const [waitStarted] = useState(() => Date.now());
  const [waiting, setWaiting] = useState(returned === "success");
  const request = useMyRequest(requestId, waiting ? POLL_MS : false);

  // Returning from the payment page proves nothing (FR-PAY-02): wait for the confirmed state.
  const state = request.data?.payment_state;
  useEffect(() => {
    if (!waiting) return;
    if (state === "PAID" || state === "NOT_REQUIRED" || state === "REFUNDED") setWaiting(false);
    const timer = setTimeout(() => setWaiting(false), Math.max(0, WAIT_MS - (Date.now() - waitStarted)));
    return () => clearTimeout(timer);
  }, [waiting, state, waitStarted]);

  if (request.isError) {
    return (
      <>
        <PageHeader
          title={t("list.title")}
          breadcrumbs={[{ label: t("nav.myRequests"), to: "/citizen/requests" }]}
        />
        <ErrorState error={request.error} onRetry={() => void request.refetch()} />
      </>
    );
  }
  if (!request.data) return <PageLoader />;
  if (request.data.status === "DRAFT") return <DraftForm request={request.data} />;
  return <SubmittedRequest request={request.data} returned={returned} waiting={waiting} />;
}

function PaymentReturn({
  request,
  returned,
  waiting,
}: {
  request: CitizenRequestDetail;
  returned: string | null;
  waiting: boolean;
}) {
  const { t } = useTranslation("requests");
  const [params, setParams] = useSearchParams();
  const dismiss = () => {
    const next = new URLSearchParams(params);
    next.delete("payment");
    setParams(next, { replace: true });
  };
  const close = (
    <Button color="inherit" size="small" onClick={dismiss}>
      {t("payment.dismiss")}
    </Button>
  );

  if (returned === "cancelled") {
    return (
      <Alert severity="info" action={close}>
        <AlertTitle>{t("payment.cancelledTitle")}</AlertTitle>
        {t("payment.cancelledBody")}
      </Alert>
    );
  }
  if (returned !== "success") return null;
  if (request.payment_state === "PAID") {
    const receipt = request.payments.find((payment) => payment.status === "SUCCEEDED");
    return (
      <Alert
        severity="success"
        action={
          receipt ? (
            <Button
              color="inherit"
              size="small"
              component={RouterLink}
              to={`/citizen/payments/${receipt.id}/receipt`}
            >
              {t("payment.viewReceipt")}
            </Button>
          ) : (
            close
          )
        }
      >
        <AlertTitle>{t("payment.confirmedTitle")}</AlertTitle>
        {t("payment.confirmedBody")}
      </Alert>
    );
  }
  if (waiting) {
    return (
      <Alert severity="info" icon={<CircularProgress size={20} />} role="status">
        <AlertTitle>{t("payment.waitingTitle")}</AlertTitle>
        {t("payment.waitingBody")}
      </Alert>
    );
  }
  return (
    <Alert
      severity="warning"
      action={
        <Button color="inherit" size="small" onClick={() => window.location.reload()}>
          {t("payment.refresh")}
        </Button>
      }
    >
      <AlertTitle>{t("payment.slowTitle")}</AlertTitle>
      {t("payment.slowBody")}
    </Alert>
  );
}

function SubmittedRequest({
  request,
  returned,
  waiting,
}: {
  request: CitizenRequestDetail;
  returned: string | null;
  waiting: boolean;
}) {
  const { t } = useTranslation("requests");
  const { t: tf } = useTranslation("feedback");
  const [cancelOpen, setCancelOpen] = useState(false);
  const [complaintOpen, setComplaintOpen] = useState(false);
  const status = request.status ?? "NEW";
  const reference = request.reference_number ?? "";
  const openDocumentRequests = request.document_requests.filter((item) => !item.fulfilled_at);
  const pastDocumentRequests = request.document_requests.filter((item) => item.fulfilled_at);

  return (
    <>
      <PageHeader
        title={t("detail.title", { reference })}
        description={
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.5, flexWrap: "wrap" }}>
            <RequestStatusChip status={status} />
            <Typography variant="body2" color="text.secondary">
              {tx(request, "service_name")} · {tx(request, "department_name")}
            </Typography>
          </Stack>
        }
        breadcrumbs={[{ label: t("nav.myRequests"), to: "/citizen/requests" }, { label: reference }]}
        actions={
          <Stack direction="row" spacing={1}>
            {request.actions.includes("COMPLAIN") && (
              <Button
                variant="outlined"
                startIcon={<ReportProblemRounded />}
                onClick={() => setComplaintOpen(true)}
              >
                {tf("complain.button")}
              </Button>
            )}
            {request.actions.includes("CANCEL") && (
              <Button
                variant="outlined"
                color="error"
                startIcon={<CancelRounded />}
                onClick={() => setCancelOpen(true)}
              >
                {t("detail.cancel")}
              </Button>
            )}
          </Stack>
        }
      />
      {complaintOpen && (
        <ComplaintDialog request={request} open={complaintOpen} onClose={() => setComplaintOpen(false)} />
      )}

      <Box
        sx={{
          display: "grid",
          gap: 3,
          gridTemplateColumns: DETAIL_COLUMNS,
          alignItems: "start",
        }}
      >
        <Stack spacing={3}>
          <PaymentReturn request={request} returned={returned} waiting={waiting} />
          <Outcome request={request} />
          <RatingSection request={request} />
          {openDocumentRequests.map((documentRequest) => (
            <RequestedDocuments
              key={documentRequest.id}
              request={request}
              documentRequest={documentRequest}
            />
          ))}
          <Section title={t("detail.answers")}>
            <AnswersList answers={request.form_answers} />
          </Section>
          <Section title={t("detail.attachments")}>
            {request.attachments.length ? (
              <Stack spacing={1.5}>
                {request.attachments.map((attachment) => (
                  <FileSlot
                    key={attachment.id}
                    name={attachment.name}
                    allowedTypes={REQUESTED_DOCUMENT_TYPES}
                    maxSizeMb={REQUESTED_DOCUMENT_MAX_MB}
                    uploadedAt={attachment.uploaded_at}
                    onOpen={() => fetchMyAttachment(request.id, attachment.id)}
                  />
                ))}
              </Stack>
            ) : (
              <Typography color="text.secondary">{t("detail.noAttachments")}</Typography>
            )}
          </Section>
          {pastDocumentRequests.length > 0 && (
            <Section title={t("detail.documentsTitle")}>
              <Stack spacing={2} divider={<Divider flexItem />}>
                {pastDocumentRequests.map((documentRequest) => (
                  <Box key={documentRequest.id}>
                    <Typography variant="body2" color="text.secondary">
                      {t("detail.fulfilledAt", { date: formatDateTime(documentRequest.fulfilled_at) })}
                    </Typography>
                    <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2.5 }}>
                      {documentRequest.items.map((item) => (
                        <li key={item.name}>{item.name}</li>
                      ))}
                    </Box>
                  </Box>
                ))}
              </Stack>
            </Section>
          )}
        </Stack>

        <Stack spacing={3} sx={SIDE_STICKY}>
          <PaymentSection request={request} />
          <TimelineSection requestId={request.id} />
          <Section title={t("detail.info")}>
            <InfoList
              columns={1}
              items={[
                { label: t("list.reference"), value: <span dir="ltr">{reference}</span> },
                { label: t("detail.department"), value: tx(request, "department_name") },
                { label: t("detail.submittedAt"), value: formatDateTime(request.submitted_at) },
                ...(request.closed_at
                  ? [{ label: t("detail.closedAt"), value: formatDateTime(request.closed_at) }]
                  : []),
              ]}
            />
          </Section>
        </Stack>
      </Box>

      <CancelDialog request={request} open={cancelOpen} onClose={() => setCancelOpen(false)} />
    </>
  );
}

/** The result: rejection reason, resulting document or collection appointment, or cancellation. */
function Outcome({ request }: { request: CitizenRequestDetail }) {
  const { t } = useTranslation("requests");
  switch (request.status) {
    case "REJECTED":
      return (
        <Alert severity="error">
          <AlertTitle>{t("detail.rejected")}</AlertTitle>
          <strong>{t("detail.rejectionReason")}:</strong> {request.rejection_reason}
        </Alert>
      );
    case "CANCELLED":
      return <Alert severity="info">{t("detail.cancelled")}</Alert>;
    case "COMPLETED":
      return (
        <Section title={t("detail.result")}>
          {request.has_result_document && (
            <Stack spacing={1.5} alignItems="flex-start">
              <Typography>{t("detail.completedDocument")}</Typography>
              <Button
                variant="contained"
                startIcon={<DownloadRounded />}
                onClick={() =>
                  void openProtected(() => fetchMyResultDocument(request.id), t("files.openError"))
                }
              >
                {t("detail.downloadResult")}
              </Button>
            </Stack>
          )}
          {request.appointment_at && (
            <Stack spacing={1.5}>
              <Typography>{t("detail.completedAppointment")}</Typography>
              <InfoList
                items={[
                  { label: t("detail.appointment"), value: formatDateTime(request.appointment_at) },
                  { label: t("detail.appointmentNotes"), value: request.appointment_notes || "—" },
                ]}
              />
            </Stack>
          )}
        </Section>
      );
    default:
      return request.actions.includes("PROVIDE_DOCUMENTS") ? null : (
        <Alert severity="info">{t("detail.processingNote")}</Alert>
      );
  }
}

/** FR-PAY-01, FR-PAY-04, FR-PAY-05: the amount, the state, the payment page and the receipts. */
function PaymentSection({ request }: { request: CitizenRequestDetail }) {
  const { t } = useTranslation("requests");
  const money = useMoney();
  const checkout = useStartCheckout();
  const state = request.payment_state;
  const note =
    state === "NOT_REQUIRED"
      ? "payment.free"
      : state === "PAID"
        ? "payment.paidNote"
        : state === "REFUNDED"
          ? "payment.refundedNote"
          : state === "PENDING"
            ? "payment.pendingNote"
            : "payment.unpaidNote";
  const receipts = request.payments.filter((payment) => payment.receipt_number);

  return (
    <Section title={t("payment.title")}>
      <InfoList
        columns={1}
        items={[
          { label: t("payment.amount"), value: money(request.amount_due) },
          { label: t("payment.state"), value: <PaymentStateChip state={state} /> },
        ]}
      />
      {(request.status !== "CANCELLED" || state === "REFUNDED") && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
          {t(note)}
        </Typography>
      )}
      {request.actions.includes("PAY") && (
        <Stack spacing={1.5} sx={{ mt: 2 }}>
          <Button
            variant="contained"
            size="large"
            startIcon={
              checkout.isPending ? <CircularProgress size={18} color="inherit" /> : <PaymentRounded />
            }
            disabled={checkout.isPending || checkout.isSuccess}
            onClick={() =>
              checkout.mutate(request.id, { onError: (failure) => toast.error(errorMessage(failure)) })
            }
          >
            {checkout.isPending || checkout.isSuccess
              ? t("payment.redirecting")
              : t(state === "PENDING" ? "payment.continuePay" : "payment.pay")}
          </Button>
          <Typography variant="caption" color="text.secondary">
            {t("payment.secureNote")}
          </Typography>
        </Stack>
      )}
      {receipts.length > 0 && (
        <Box sx={{ mt: 2 }}>
          <Typography variant="subtitle2" sx={{ mb: 1 }}>
            {t("payment.history")}
          </Typography>
          <Stack spacing={1}>
            {receipts.map((payment) => (
              <Stack key={payment.id} direction="row" spacing={1} alignItems="center">
                <ReceiptLongRounded fontSize="small" color="action" />
                <Link component={RouterLink} to={`/citizen/payments/${payment.id}/receipt`} dir="ltr">
                  {payment.receipt_number}
                </Link>
                <Typography variant="body2" color="text.secondary">
                  {t(`paymentStatus.${payment.status ?? "SUCCEEDED"}`)}
                </Typography>
              </Stack>
            ))}
          </Stack>
        </Box>
      )}
      {request.payments
        .filter((payment) => payment.status === "FAILED" && payment.failure_reason)
        .slice(0, 1)
        .map((payment) => (
          <Typography key={payment.id} variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
            {translateServerMessage(payment.failure_reason ?? "")}
          </Typography>
        ))}
    </Section>
  );
}

/** FR-REQ-08: upload every document the employee asked for, then send them back. */
function RequestedDocuments({
  request,
  documentRequest,
}: {
  request: CitizenRequestDetail;
  documentRequest: CitizenDocumentRequest;
}) {
  const { t } = useTranslation("requests");
  const upload = useUploadRequestedDocument(request.id);
  const provide = useProvideDocuments(request.id);
  const [errors, setErrors] = useState<Record<number, string>>({});
  const fileOf = (index: number) => documentRequest.files.find((file) => file.item_index === index);
  const complete = documentRequest.items.every((_, index) => fileOf(index));

  const send = () =>
    provide.mutate(documentRequest.id, {
      onSuccess: () => toast.success(t("detail.documentsSent")),
      onError: (failure) => toast.error(errorMessage(failure)),
    });

  return (
    <Section title={t("detail.documentsTitle")} hint={t("detail.documentsHint")}>
      <Alert severity="warning" sx={{ mb: 2 }}>
        <strong>{t("detail.documentsReason")}:</strong> {documentRequest.reason}
      </Alert>
      <Stack spacing={1.5}>
        {documentRequest.items.map((item, index) => {
          const file = fileOf(index);
          return (
            <FileSlot
              key={`${documentRequest.id}-${index}`}
              name={tx(item)}
              description={tx(item, "description")}
              allowedTypes={REQUESTED_DOCUMENT_TYPES}
              maxSizeMb={REQUESTED_DOCUMENT_MAX_MB}
              uploadedAt={file?.uploaded_at}
              onOpen={file ? () => fetchMyAttachment(request.id, file.id) : undefined}
              onUpload={(chosen) =>
                upload
                  .mutateAsync({ documentRequestId: documentRequest.id, itemIndex: index, file: chosen })
                  .then(
                    () => {
                      setErrors((current) => ({ ...current, [index]: "" }));
                      toast.success(t("files.uploaded"));
                    },
                    (failure: unknown) => {
                      const fields = failure instanceof ApiError ? fieldErrorMessages(failure) : {};
                      setErrors((current) => ({ ...current, [index]: fields.file ?? errorMessage(failure) }));
                    },
                  )
              }
              error={errors[index]}
            />
          );
        })}
      </Stack>
      <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mt: 2 }}>
        <Button
          variant="contained"
          startIcon={<SendRounded />}
          disabled={!complete || provide.isPending}
          onClick={send}
        >
          {t("detail.sendDocuments")}
        </Button>
        {!complete && (
          <Typography variant="body2" color="text.secondary">
            {t("detail.documentsMissing")}
          </Typography>
        )}
      </Stack>
    </Section>
  );
}

/** FR-REQ-09: before processing starts, with an optional reason; a paid fee is refunded. */
function CancelDialog({
  request,
  open,
  onClose,
}: {
  request: CitizenRequestDetail;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation("requests");
  const cancel = useCancelRequest(request.id);
  const [reason, setReason] = useState("");
  return (
    <ConfirmDialog
      open={open}
      title={t("detail.cancelTitle", { reference: request.reference_number })}
      tone="danger"
      confirmLabel={t("detail.cancelConfirm")}
      cancelLabel={t("detail.keep")}
      loading={cancel.isPending}
      onClose={onClose}
      onConfirm={() =>
        cancel.mutate(reason.trim(), {
          onSuccess: () => {
            toast.success(t("detail.cancelledToast"));
            onClose();
          },
          onError: (failure) => {
            toast.error(errorMessage(failure));
            onClose();
          },
        })
      }
    >
      <Typography sx={{ mb: 2 }}>{t("detail.cancelBody")}</Typography>
      <TextField
        label={t("detail.cancelReason")}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        multiline
        minRows={2}
        fullWidth
        slotProps={{ htmlInput: { maxLength: 500 } }}
      />
    </ConfirmDialog>
  );
}
