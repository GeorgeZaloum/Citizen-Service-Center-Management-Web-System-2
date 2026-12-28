import CheckCircleRounded from "@mui/icons-material/CheckCircleOutlined";
import EditRounded from "@mui/icons-material/EditOutlined";
import PaymentRounded from "@mui/icons-material/PaymentOutlined";
import SendRounded from "@mui/icons-material/SendOutlined";
import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, Navigate, useParams } from "react-router-dom";

import { BackArrow } from "@/components/common/ForwardArrow";
import type { CitizenRequestDetail } from "@/api/contracts";
import { ApiError } from "@/api/errors";
import { ErrorState } from "@/components/common/ErrorState";
import { PageHeader } from "@/components/common/PageHeader";
import { fetchMyAttachment } from "@/features/my-requests/api";
import { useMyRequest, useSubmitRequest } from "@/features/my-requests/hooks";
import { useStartCheckout } from "@/features/payments/hooks";
import { errorMessage } from "@/lib/error-messages";
import { toast } from "@/lib/toast";
import { tx } from "@/lib/data-text";

import { AnswersList, CostBreakdown, FileSlot, PageLoader, Section } from "./RequestParts";

/** FR-REQ-03: everything the citizen is about to send, what is missing, then FR-REQ-04 submission. */
export default function MyRequestReviewPage() {
  const { t } = useTranslation("requests");
  const requestId = Number(useParams().requestId);
  const request = useMyRequest(requestId);
  // Held here: once the server accepts the submission the cached request is no longer a draft,
  // and the page must show the reference number instead of leaving for the request page.
  const submit = useSubmitRequest(requestId);

  if (submit.isSuccess) return <Submitted request={request.data ?? submit.data} />;
  if (request.isError) {
    return (
      <>
        <PageHeader
          title={t("review.title")}
          breadcrumbs={[{ label: t("nav.myRequests"), to: "/citizen/requests" }]}
        />
        <ErrorState error={request.error} onRetry={() => void request.refetch()} />
      </>
    );
  }
  if (!request.data) return <PageLoader />;
  if (request.data.status !== "DRAFT") return <Navigate to={`/citizen/requests/${requestId}`} replace />;
  return <Review request={request.data} submit={submit} />;
}

function Review({
  request,
  submit,
}: {
  request: CitizenRequestDetail;
  submit: ReturnType<typeof useSubmitRequest>;
}) {
  const { t } = useTranslation("requests");
  const [versionChanged, setVersionChanged] = useState(false);
  const editPath = `/citizen/requests/${request.id}`;
  const missingFields = request.form_answers.filter((answer) =>
    request.missing?.fields.includes(answer.field_id),
  );
  const missingDocuments = request.required_attachments.filter((item) =>
    request.missing?.attachments.includes(item.id),
  );
  const complete = !missingFields.length && !missingDocuments.length;
  const editButton = (
    <Button size="small" startIcon={<EditRounded />} component={RouterLink} to={editPath}>
      {t("review.edit")}
    </Button>
  );

  const send = () =>
    submit.mutate(undefined, {
      onError: (failure) => {
        // The draft was moved to the newest version of the service: review it again.
        if (failure instanceof ApiError && failure.code === "service_version_changed")
          setVersionChanged(true);
        else toast.error(errorMessage(failure));
      },
    });

  return (
    <>
      <PageHeader
        title={t("review.title")}
        description={t("review.subtitle")}
        breadcrumbs={[
          { label: t("nav.myRequests"), to: "/citizen/requests" },
          { label: t("form.title", { service: tx(request, "service_name") }), to: editPath },
          { label: t("review.title") },
        ]}
      />
      <Stack spacing={3} sx={{ maxWidth: 880 }}>
        {versionChanged && <Alert severity="warning">{t("review.versionChanged")}</Alert>}
        {complete ? (
          <Alert severity="success" icon={<CheckCircleRounded />}>
            {t("review.complete")}
          </Alert>
        ) : (
          <Alert severity="warning">
            <AlertTitle>{t("review.missingTitle")}</AlertTitle>
            {t("review.missingBody")}
            <Box component="ul" sx={{ m: 0, mt: 1, pl: 2.5 }}>
              {missingFields.map((field) => (
                <li key={`f${field.field_id}`}>{t("review.missingField", { label: tx(field, "label") })}</li>
              ))}
              {missingDocuments.map((item) => (
                <li key={`d${item.id}`}>{t("review.missingDocument", { name: tx(item) })}</li>
              ))}
            </Box>
          </Alert>
        )}

        <Section title={t("form.answers")} action={editButton}>
          <AnswersList answers={request.form_answers} />
        </Section>

        <Section title={t("form.documents")} action={editButton}>
          {request.required_attachments.length ? (
            <Stack spacing={1.5}>
              {request.required_attachments.map((requirement) => {
                const attachment = request.attachments.find((item) => item.id === requirement.attachment_id);
                return (
                  <FileSlot
                    key={requirement.id}
                    name={tx(requirement)}
                    required={requirement.is_required}
                    allowedTypes={requirement.allowed_types}
                    maxSizeMb={requirement.max_size_mb}
                    uploadedAt={attachment?.uploaded_at}
                    onOpen={attachment ? () => fetchMyAttachment(request.id, attachment.id) : undefined}
                  />
                );
              })}
            </Stack>
          ) : (
            <Typography color="text.secondary">{t("form.noDocuments")}</Typography>
          )}
        </Section>

        <Section title={t("review.cost")} hint={request.cost.total ? t("review.paymentNote") : undefined}>
          <CostBreakdown cost={request.cost} />
        </Section>

        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
          <Button
            variant="contained"
            size="large"
            startIcon={<SendRounded />}
            disabled={!complete || submit.isPending}
            onClick={send}
          >
            {submit.isPending ? t("review.submitting") : t("review.submit")}
          </Button>
          <Button size="large" component={RouterLink} to={editPath} startIcon={<BackArrow />}>
            {t("review.backToEdit")}
          </Button>
        </Stack>
      </Stack>
    </>
  );
}

/** FR-REQ-04, FR-REQ-05: the reference number, and the department the request reached. */
function Submitted({ request }: { request: CitizenRequestDetail }) {
  const { t } = useTranslation("requests");
  const checkout = useStartCheckout();
  return (
    <Card sx={{ maxWidth: 640, mx: "auto", mt: { xs: 2, md: 6 }, textAlign: "center" }}>
      <CardContent sx={{ p: { xs: 3, md: 5 } }}>
        <CheckCircleRounded color="success" sx={{ fontSize: 64 }} aria-hidden="true" />
        <Typography variant="h5" component="h1" sx={{ mt: 1 }}>
          {t("review.submittedTitle")}
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 1 }}>
          {t("list.reference")}
        </Typography>
        <Typography
          variant="h4"
          component="p"
          dir="ltr"
          sx={{ fontWeight: 700, letterSpacing: 1, color: "primary.main", my: 1 }}
        >
          {request.reference_number}
        </Typography>
        <Typography sx={{ mb: 3 }}>
          {t("review.submittedBody", { department: tx(request, "department_name") })}
        </Typography>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} justifyContent="center">
          {request.actions.includes("PAY") && (
            <Button
              variant="contained"
              size="large"
              startIcon={<PaymentRounded />}
              disabled={checkout.isPending || checkout.isSuccess}
              onClick={() =>
                checkout.mutate(request.id, { onError: (failure) => toast.error(errorMessage(failure)) })
              }
            >
              {checkout.isPending || checkout.isSuccess ? t("payment.redirecting") : t("review.payNow")}
            </Button>
          )}
          <Button
            variant="outlined"
            size="large"
            component={RouterLink}
            to={`/citizen/requests/${request.id}`}
          >
            {t("review.viewRequest")}
          </Button>
        </Stack>
      </CardContent>
    </Card>
  );
}
