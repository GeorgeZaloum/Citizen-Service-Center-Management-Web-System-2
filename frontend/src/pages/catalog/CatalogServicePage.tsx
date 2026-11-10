import SearchOffRounded from "@mui/icons-material/SearchOffRounded";
import SendRounded from "@mui/icons-material/SendRounded";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import CircularProgress from "@mui/material/CircularProgress";
import Container from "@mui/material/Container";
import Stack from "@mui/material/Stack";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useNavigate, useParams } from "react-router-dom";

import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { InfoList } from "@/components/common/InfoList";
import { PageHeader } from "@/components/common/PageHeader";
import { ServiceRequirements } from "@/components/services/ServiceRequirements";
import { ServiceStamps } from "@/components/services/ServiceStamps";
import { ApiError } from "@/api/errors";
import { useCreateDraft, useMyRequests } from "@/features/my-requests/hooks";
import { costLabel, daysLabel } from "@/features/services/format";
import { useCatalogService } from "@/features/services/hooks";
import { errorMessage } from "@/lib/error-messages";
import { toast } from "@/lib/toast";

/**
 * UC-28: the requirements, fees and completion time before applying. "Apply" leads to the login
 * page for visitors (4a), is refused to staff (4b), and starts a draft for a citizen (FR-REQ-06),
 * or continues the draft already started for this service.
 */
export default function CatalogServicePage() {
  const { t } = useTranslation("services");
  const { t: tc } = useTranslation();
  const serviceId = Number(useParams().serviceId);
  const query = useCatalogService(serviceId);
  const [applyMessage, setApplyMessage] = useState<string | null>(null);
  const { t: tr } = useTranslation("requests");
  const navigate = useNavigate();
  const createDraft = useCreateDraft();
  const citizen = query.data?.apply === "AVAILABLE";
  const drafts = useMyRequests({ status: "DRAFT", page_size: 100 }, citizen);
  const draft = drafts.data?.items.find((item) => item.service_id === serviceId);

  if (query.isError) {
    const unavailable = query.error instanceof ApiError && query.error.status === 404;
    return (
      <Container maxWidth="md" sx={{ py: 6 }}>
        {unavailable ? (
          // UC-28 2a: suspended service or department, or a stale link.
          <EmptyState
            icon={<SearchOffRounded fontSize="large" />}
            title={t("catalog.unavailableTitle")}
            description={t("catalog.unavailableBody")}
            action={
              <Button variant="contained" component={RouterLink} to="/services">
                {t("catalog.backToCatalog")}
              </Button>
            }
          />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </Container>
    );
  }
  if (!query.data) {
    return (
      <Box role="status" sx={{ py: 10, display: "grid", placeItems: "center" }}>
        <CircularProgress size={32} />
      </Box>
    );
  }

  const { service, apply } = query.data;
  const onApply = () => {
    if (apply === "CITIZENS_ONLY") {
      setApplyMessage(t("catalog.applyCitizensOnly"));
      return;
    }
    createDraft.mutate(service.id, {
      onSuccess: (request) => {
        toast.success(tr("apply.started"));
        navigate(`/citizen/requests/${request.id}`);
      },
      onError: (failure) => toast.error(errorMessage(failure)),
    });
  };

  return (
    <Container maxWidth="md" sx={{ py: { xs: 4, md: 6 } }}>
      <PageHeader
        title={service.name}
        description={service.department_name}
        breadcrumbs={[{ label: t("catalog.title"), to: "/services" }, { label: service.name }]}
      />
      <Stack spacing={3}>
        <Card>
          <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
            <InfoList
              columns={3}
              items={[
                { label: t("catalog.department"), value: service.department_name },
                { label: t("catalog.completion"), value: daysLabel(t, service.completion_days) },
                { label: t("catalog.cost"), value: costLabel(t, service) },
              ]}
            />
            <Box component="p" sx={{ mt: 2.5, mb: 0, whiteSpace: "pre-line" }}>
              {service.description}
            </Box>
          </CardContent>
        </Card>
        <Card>
          <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
            <ServiceRequirements fields={service.form_fields} attachments={service.required_attachments} />
          </CardContent>
        </Card>
        {!service.is_free && (
          <Card>
            <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
              <ServiceStamps stamps={service.stamps} fee={service.fee ?? 0} />
            </CardContent>
          </Card>
        )}
        <Card>
          <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
            {apply === "LOGIN_REQUIRED" ? (
              <Stack spacing={2}>
                <Alert severity="info">{t("catalog.applyLogin")}</Alert>
                <Stack direction="row" spacing={1}>
                  <Button variant="contained" component={RouterLink} to="/login" startIcon={<SendRounded />}>
                    {tc("actions.login")}
                  </Button>
                  <Button component={RouterLink} to="/register">
                    {tc("actions.register")}
                  </Button>
                </Stack>
              </Stack>
            ) : (
              <Stack spacing={2} alignItems="flex-start">
                {draft && (
                  <Alert
                    severity="info"
                    sx={{ alignSelf: "stretch" }}
                    action={
                      <Button
                        color="inherit"
                        size="small"
                        component={RouterLink}
                        to={`/citizen/requests/${draft.id}`}
                      >
                        {tr("apply.continueDraft")}
                      </Button>
                    }
                  >
                    {tr("apply.existingDraft")}
                  </Alert>
                )}
                <Button
                  variant={draft ? "outlined" : "contained"}
                  size="large"
                  startIcon={<SendRounded />}
                  disabled={createDraft.isPending}
                  onClick={onApply}
                >
                  {createDraft.isPending
                    ? tr("apply.starting")
                    : citizen
                      ? tr(draft ? "apply.newRequest" : "apply.button")
                      : t("catalog.apply")}
                </Button>
                {applyMessage && (
                  <Alert severity={apply === "CITIZENS_ONLY" ? "warning" : "info"}>{applyMessage}</Alert>
                )}
              </Stack>
            )}
          </CardContent>
        </Card>
      </Stack>
    </Container>
  );
}
