import SearchOffRounded from "@mui/icons-material/SearchOffOutlined";
import SendRounded from "@mui/icons-material/SendOutlined";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Collapse from "@mui/material/Collapse";
import Container from "@mui/material/Container";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useNavigate, useParams } from "react-router-dom";

import { MonthCalendar } from "@/components/calendar/MonthCalendar";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { InfoList } from "@/components/common/InfoList";
import { PageHeader } from "@/components/common/PageHeader";
import { ServiceRequirements } from "@/components/services/ServiceRequirements";
import { ServiceStamps } from "@/components/services/ServiceStamps";
import { ApiError } from "@/api/errors";
import { useCreateDraft, useMyRequests } from "@/features/my-requests/hooks";
import { costLabel, daysLabel } from "@/features/services/format";
import { useExpectedDate } from "@/features/center-settings/hooks";
import { useCatalogService } from "@/features/services/hooks";
import { errorMessage } from "@/lib/error-messages";
import { formatDateTime } from "@/lib/format";
import { toast } from "@/lib/toast";
import { tx } from "@/lib/data-text";
import { EagleLoader } from "@/components/eagle/EagleLoader";
import { useCurrentUser } from "@/features/auth";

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
  const currentUser = useCurrentUser();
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
      <Box sx={{ py: 10, display: "grid", placeItems: "center" }}>
        <EagleLoader size={88} />
      </Box>
    );
  }

  const { service, apply } = query.data;
  const withNav = currentUser?.role === "CITIZEN" || currentUser?.role === "EMPLOYEE";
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
    <Container maxWidth="md" sx={{ pt: { xs: 4, md: 6 }, pb: { xs: 14, md: 6 } }}>
      <PageHeader
        title={tx(service)}
        description={tx(service, "department_name")}
        breadcrumbs={[{ label: t("catalog.title"), to: "/services" }, { label: tx(service) }]}
      />
      <Stack spacing={3}>
        <Card>
          <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
            <InfoList
              columns={3}
              items={[
                { label: t("catalog.department"), value: tx(service, "department_name") },
                { label: t("catalog.completion"), value: daysLabel(t, service.completion_days) },
                { label: t("catalog.cost"), value: costLabel(t, service) },
              ]}
            />
            <Box component="p" sx={{ mt: 2.5, mb: 0, whiteSpace: "pre-line" }}>
              {tx(service, "description")}
            </Box>
          </CardContent>
        </Card>
        <Card>
          <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
            <ServiceRequirements fields={service.form_fields} attachments={service.required_attachments} />
          </CardContent>
        </Card>
        {service.available && <ExpectedDateCard days={service.completion_days} free={service.is_free} />}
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
      {/* On a phone the main action stays at hand: a bar fixed to the bottom with the total and the
          button (the same action as the card above). */}
      <Box
        sx={{
          display: { xs: "flex", md: "none" },
          position: "fixed",
          insetInline: 0,
          // Above the bottom navigation of a signed-in citizen or employee (PublicLayout shows it).
          bottom: withNav ? (theme) => theme.layout.bottomNavHeight : 0,
          zIndex: (theme) => theme.zIndex.appBar,
          alignItems: "center",
          gap: 1.5,
          px: 2,
          py: 1.25,
          pb: withNav ? 1.25 : "calc(10px + env(safe-area-inset-bottom))",
          bgcolor: "background.paper",
          borderTop: 1,
          borderColor: "divider",
          boxShadow: "0 -8px 24px rgba(0,0,0,0.12)",
        }}
      >
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Box sx={{ fontSize: "0.72rem", color: "text.secondary" }}>{t("catalog.cost")}</Box>
          <Box
            sx={{
              fontWeight: 700,
              fontSize: "0.95rem",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {costLabel(t, service)}
          </Box>
        </Box>
        {apply === "LOGIN_REQUIRED" ? (
          <Button variant="contained" component={RouterLink} to="/login" startIcon={<SendRounded />}>
            {tc("actions.login")}
          </Button>
        ) : (
          <Button
            variant="contained"
            startIcon={<SendRounded />}
            disabled={createDraft.isPending}
            onClick={onApply}
            sx={{ flexShrink: 0 }}
          >
            {createDraft.isPending ? tr("apply.starting") : citizen ? tr("apply.button") : t("catalog.apply")}
          </Button>
        )}
      </Box>
    </Container>
  );
}

/** UC-86: when this service would be done if the citizen applied now, and the calendar it is counted with. */
function ExpectedDateCard({ days, free }: { days: number; free: boolean }) {
  const { t } = useTranslation("services");
  const [open, setOpen] = useState(false);
  const expected = useExpectedDate(days);
  return (
    <Card>
      <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={2}
          alignItems={{ sm: "center" }}
          justifyContent="space-between"
        >
          <Box>
            <Typography variant="h6" component="h2">
              {t("catalog.expectedTitle")}
            </Typography>
            <Typography sx={{ fontWeight: 600 }}>
              {expected.data ? formatDateTime(expected.data.due_at) : "—"}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t(free ? "catalog.expectedFree" : "catalog.expectedPaid")}
            </Typography>
          </Box>
          <Button
            variant="outlined"
            aria-expanded={open}
            sx={{ flexShrink: 0 }}
            onClick={() => setOpen((value) => !value)}
          >
            {t(open ? "catalog.hideCalendar" : "catalog.showCalendar")}
          </Button>
        </Stack>
        <Collapse in={open} mountOnEnter>
          <Box sx={{ pt: 3 }}>
            <MonthCalendar />
          </Box>
        </Collapse>
      </CardContent>
    </Card>
  );
}
