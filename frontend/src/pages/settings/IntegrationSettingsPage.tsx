import CheckCircleRounded from "@mui/icons-material/CheckCircleOutlined";
import ExpandMoreRounded from "@mui/icons-material/ExpandMoreOutlined";
import RemoveCircleOutlineRounded from "@mui/icons-material/RemoveCircleOutlineOutlined";
import SendRounded from "@mui/icons-material/SendOutlined";
import Accordion from "@mui/material/Accordion";
import AccordionDetails from "@mui/material/AccordionDetails";
import AccordionSummary from "@mui/material/AccordionSummary";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Chip from "@mui/material/Chip";
import FormControlLabel from "@mui/material/FormControlLabel";
import Divider from "@mui/material/Divider";
import Grid from "@mui/material/Grid2";
import Link from "@mui/material/Link";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { IntegrationSettings, IntegrationSettingsRequest } from "@/api/contracts";
import { ApiError } from "@/api/errors";
import { ErrorState } from "@/components/common/ErrorState";
import { PageHeader } from "@/components/common/PageHeader";
import {
  useIntegrationSettings,
  useSendTestEmail,
  useUpdateIntegrationSettings,
} from "@/features/center-settings/hooks";
import { errorMessage, fieldErrorMessages } from "@/lib/error-messages";
import { EMAIL_PATTERN } from "@/lib/validators";
import { toast } from "@/lib/toast";
import { joinOr } from "@/lib/format";

type Secret = "stripe_secret_key" | "stripe_webhook_secret" | "smtp_password";
const SECRETS: Secret[] = ["stripe_secret_key", "stripe_webhook_secret", "smtp_password"];

/** IntegrationSettingsService.KEY_PREFIXES: only Stripe Test Mode keys are accepted. */
const PREFIXES: Record<string, string[]> = {
  stripe_publishable_key: ["pk_test_"],
  stripe_secret_key: ["sk_test_", "rk_test_"],
  stripe_webhook_secret: ["whsec_"],
};

interface Values {
  stripe_publishable_key: string;
  smtp_host: string;
  smtp_port: string;
  smtp_username: string;
  smtp_use_tls: boolean;
  smtp_from_email: string;
  smtp_from_name: string;
}

/** An empty mail server is filled in for Gmail, the case the guide on the page explains. */
const GMAIL_HOST = "smtp.gmail.com";

const toForm = (settings: IntegrationSettings): Values => ({
  stripe_publishable_key: settings.stripe_publishable_key ?? "",
  smtp_host: settings.smtp_host || GMAIL_HOST,
  smtp_port: String(settings.smtp_port ?? 587),
  smtp_username: settings.smtp_username ?? "",
  smtp_use_tls: settings.smtp_use_tls ?? true,
  smtp_from_email: settings.smtp_from_email ?? "",
  smtp_from_name: settings.smtp_from_name ?? "",
});

const EMPTY_SECRETS: Record<Secret, string> = {
  stripe_secret_key: "",
  stripe_webhook_secret: "",
  smtp_password: "",
};
const NO_CLEAR: Record<Secret, boolean> = {
  stripe_secret_key: false,
  stripe_webhook_secret: false,
  smtp_password: false,
};

/**
 * FR-SET-03: the Stripe Test Mode keys and the mail server. A secret is never shown: the page says
 * whether it is saved and its last four characters; left empty it keeps the saved value.
 */
export default function IntegrationSettingsPage() {
  const { t } = useTranslation("requests");
  const { t: tc } = useTranslation();
  const settings = useIntegrationSettings();
  const update = useUpdateIntegrationSettings();
  const [values, setValues] = useState<Values | null>(null);
  const [secrets, setSecrets] = useState(EMPTY_SECRETS);
  const [clear, setClear] = useState(NO_CLEAR);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (settings.data) setValues(toForm(settings.data));
  }, [settings.data]);

  const reset = () => {
    if (settings.data) setValues(toForm(settings.data));
    setSecrets(EMPTY_SECRETS);
    setClear(NO_CLEAR);
    setErrors({});
  };

  const validate = (form: Values): Record<string, string> => {
    const problems: Record<string, string> = {};
    const keys: Record<string, string> = { stripe_publishable_key: form.stripe_publishable_key, ...secrets };
    for (const [field, prefixes] of Object.entries(PREFIXES)) {
      const value = keys[field].trim();
      if (value && !prefixes.some((prefix) => value.startsWith(prefix))) {
        problems[field] = t("integrations.wrongPrefix", { prefix: joinOr(prefixes) });
      }
    }
    const port = Number(form.smtp_port);
    if (!Number.isInteger(port) || port < 1 || port > 65535)
      problems.smtp_port = t("integrations.portInvalid");
    if (form.smtp_from_email.trim() && !EMAIL_PATTERN.test(form.smtp_from_email.trim())) {
      problems.smtp_from_email = t("integrations.emailInvalid");
    }
    return problems;
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!values) return;
    const problems = validate(values);
    setErrors(problems);
    if (Object.keys(problems).length) return;
    const input: IntegrationSettingsRequest = {
      stripe_publishable_key: values.stripe_publishable_key.trim(),
      smtp_host: values.smtp_host.trim(),
      smtp_port: Number(values.smtp_port),
      smtp_username: values.smtp_username.trim(),
      smtp_use_tls: values.smtp_use_tls,
      smtp_from_email: values.smtp_from_email.trim(),
      smtp_from_name: values.smtp_from_name.trim(),
    };
    // A secret left out keeps its saved value; an empty string clears it.
    for (const secret of SECRETS) {
      if (secrets[secret].trim()) input[secret] = secrets[secret].trim();
      else if (clear[secret]) input[secret] = "";
    }
    update.mutate(input, {
      onSuccess: () => {
        setSecrets(EMPTY_SECRETS);
        setClear(NO_CLEAR);
        toast.success(t("integrations.saved"));
      },
      onError: (failure) => {
        if (failure instanceof ApiError) setErrors(fieldErrorMessages(failure));
        toast.error(errorMessage(failure));
      },
    });
  };

  const text = (
    field: keyof Omit<Values, "smtp_use_tls">,
    label: string,
    extra: { ltr?: boolean; helper?: string } = {},
  ) => (
    <TextField
      label={label}
      value={values?.[field] ?? ""}
      onChange={(event) => setValues((current) => current && { ...current, [field]: event.target.value })}
      error={!!errors[field]}
      helperText={errors[field] || extra.helper || " "}
      fullWidth
      slotProps={{ htmlInput: { dir: extra.ltr ? "ltr" : undefined, spellCheck: false } }}
    />
  );

  const secretField = (secret: Secret, label: string, help?: { keep: string; new: string }) => {
    const data = settings.data;
    const isSet =
      secret === "smtp_password"
        ? !!data?.smtp_password_set
        : secret === "stripe_secret_key"
          ? !!data?.stripe_secret_key_set
          : !!data?.stripe_webhook_secret_set;
    const last4 =
      secret === "stripe_secret_key"
        ? data?.stripe_secret_key_hint
        : secret === "stripe_webhook_secret"
          ? data?.stripe_webhook_secret_hint
          : "";
    return (
      <Stack spacing={1}>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: "wrap" }}>
          <Chip
            size="small"
            icon={isSet && !clear[secret] ? <CheckCircleRounded /> : <RemoveCircleOutlineRounded />}
            color={isSet && !clear[secret] ? "success" : "default"}
            variant="outlined"
            label={
              clear[secret]
                ? t("integrations.clearing")
                : isSet
                  ? last4
                    ? t("integrations.secretSet", { hint: last4.replace("…", "") })
                    : t("integrations.secretSetNoHint")
                  : t("integrations.secretNotSet")
            }
          />
          {isSet && (
            <Button
              size="small"
              color={clear[secret] ? "inherit" : "error"}
              onClick={() => {
                setClear((current) => ({ ...current, [secret]: !current[secret] }));
                setSecrets((current) => ({ ...current, [secret]: "" }));
              }}
            >
              {clear[secret] ? t("integrations.undoClear") : t("integrations.clear")}
            </Button>
          )}
        </Stack>
        <TextField
          type="password"
          label={label}
          value={secrets[secret]}
          disabled={clear[secret]}
          autoComplete="new-password"
          slotProps={{ htmlInput: { dir: "ltr", spellCheck: false } }}
          onChange={(event) => setSecrets((current) => ({ ...current, [secret]: event.target.value }))}
          error={!!errors[secret]}
          helperText={
            errors[secret] ||
            (help ? (isSet ? help.keep : help.new) : null) ||
            (PREFIXES[secret]
              ? t(isSet ? "integrations.keepHintPrefix" : "integrations.newHintPrefix", {
                  prefix: PREFIXES[secret].join(" / "),
                })
              : t(isSet ? "integrations.keepHint" : "integrations.newHint"))
          }
          fullWidth
        />
      </Stack>
    );
  };

  const card = (title: string, hint: string, children: ReactNode) => (
    <Card>
      <CardContent sx={{ p: { xs: 2.5, md: 3.5 } }}>
        <Typography variant="h6" component="h2">
          {title}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
          {hint}
        </Typography>
        {children}
      </CardContent>
    </Card>
  );

  return (
    <>
      <PageHeader title={t("integrations.title")} description={t("integrations.subtitle")} />
      {settings.isError ? (
        <Card>
          <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />
        </Card>
      ) : !values ? (
        <Skeleton variant="rounded" height={420} sx={{ maxWidth: 760 }} />
      ) : (
        <Stack component="form" noValidate onSubmit={submit} spacing={3} sx={{ maxWidth: 760 }}>
          {card(
            t("integrations.stripe"),
            t("integrations.stripeHint"),
            <Stack spacing={2}>
              {text("stripe_publishable_key", t("integrations.publishableKey"), {
                ltr: true,
                helper: t("integrations.startsWith", { prefix: "pk_test_" }),
              })}
              {secretField("stripe_secret_key", t("integrations.secretKey"))}
              {secretField("stripe_webhook_secret", t("integrations.webhookSecret"))}
              <Typography variant="caption" color="text.secondary">
                {t("integrations.webhookHint")}
              </Typography>
            </Stack>,
          )}
          <Card component="section" aria-label={t("integrations.smtp")}>
            <CardContent sx={{ p: { xs: 2.5, md: 3.5 } }}>
              <Stack
                direction="row"
                spacing={2}
                sx={{ justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", mb: 2.5 }}
              >
                <Box>
                  <Typography variant="h6" component="h2">
                    {t("integrations.smtp")}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {t("integrations.smtpHint")}
                  </Typography>
                </Box>
                <Chip
                  size="small"
                  icon={
                    settings.data?.smtp_configured ? <CheckCircleRounded /> : <RemoveCircleOutlineRounded />
                  }
                  color={settings.data?.smtp_configured ? "success" : "default"}
                  label={
                    settings.data?.smtp_configured
                      ? t("integrations.smtpConnected")
                      : t("integrations.smtpNotConnected")
                  }
                />
              </Stack>
              <Accordion disableGutters variant="outlined" sx={{ mb: 2.5, "&::before": { display: "none" } }}>
                <AccordionSummary expandIcon={<ExpandMoreRounded />}>
                  <Typography color="primary" fontWeight={600}>
                    {t("integrations.guideTitle")}
                  </Typography>
                </AccordionSummary>
                <AccordionDetails>
                  <Typography fontWeight={600} gutterBottom>
                    {t("integrations.guideIntro")}
                  </Typography>
                  <Box component="ol" sx={{ m: 0, ps: 3, "& li": { mb: 0.75 } }}>
                    <li>{t("integrations.guide1")}</li>
                    <li>
                      {t("integrations.guide2")}{" "}
                      <Link
                        href="https://myaccount.google.com/apppasswords"
                        target="_blank"
                        rel="noreferrer"
                        dir="ltr"
                      >
                        myaccount.google.com/apppasswords
                      </Link>
                    </li>
                    <li>{t("integrations.guide3")}</li>
                    <li>{t("integrations.guide4")}</li>
                  </Box>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                    {t("integrations.guideOther")}
                  </Typography>
                </AccordionDetails>
              </Accordion>
              <Grid container spacing={2}>
                <Grid size={{ xs: 12, sm: 6 }}>
                  {text("smtp_from_name", t("integrations.fromName"), {
                    helper: t("integrations.fromNameHelp"),
                  })}
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  {text("smtp_from_email", t("integrations.fromEmail"), {
                    ltr: true,
                    helper: t("integrations.fromEmailHelp"),
                  })}
                </Grid>
                <Grid size={12}>
                  {secretField("smtp_password", t("integrations.appPassword"), {
                    keep: t("integrations.appPasswordKeep"),
                    new: t("integrations.appPasswordHelp"),
                  })}
                </Grid>
              </Grid>
              <Accordion disableGutters variant="outlined" sx={{ mt: 1, "&::before": { display: "none" } }}>
                <AccordionSummary expandIcon={<ExpandMoreRounded />}>
                  <Typography fontWeight={600}>{t("integrations.advanced")}</Typography>
                </AccordionSummary>
                <AccordionDetails>
                  <Grid container spacing={2}>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      {text("smtp_username", t("integrations.username"), {
                        ltr: true,
                        helper: t("integrations.usernameHelp"),
                      })}
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      {text("smtp_host", t("integrations.host"), { ltr: true })}
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      {text("smtp_port", t("integrations.port"), { ltr: true })}
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <FormControlLabel
                        control={
                          <Switch
                            checked={values.smtp_use_tls}
                            onChange={(event) =>
                              setValues(
                                (current) => current && { ...current, smtp_use_tls: event.target.checked },
                              )
                            }
                          />
                        }
                        label={t("integrations.useTls")}
                      />
                    </Grid>
                  </Grid>
                </AccordionDetails>
              </Accordion>
              <TestEmail ready={!!settings.data?.smtp_configured} />
            </CardContent>
          </Card>
          <Box sx={{ display: "flex", gap: 1, justifyContent: "flex-end" }}>
            <Button color="inherit" disabled={update.isPending} onClick={reset}>
              {tc("actions.cancel")}
            </Button>
            <Button type="submit" variant="contained" disabled={update.isPending}>
              {tc("actions.save")}
            </Button>
          </Box>
        </Stack>
      )}
    </>
  );
}

/** The mail server answers in English; the common causes get the page's own words. */
function explainMailFailure(reason: string, t: (key: string) => string): string {
  const text = reason.toLowerCase();
  if (text.includes("not configured")) return t("integrations.failNotConfigured");
  if (text.includes("535") || text.includes("username and password") || text.includes("authentication"))
    return t("integrations.failLogin");
  if (text.includes("timed out") || text.includes("getaddrinfo") || text.includes("connection"))
    return t("integrations.failConnect");
  return reason;
}

/** FR-SET-03: one test email through the saved mail server; disabled until it is saved. */
function TestEmail({ ready }: { ready: boolean }) {
  const { t } = useTranslation("requests");
  const send = useSendTestEmail();
  const [to, setTo] = useState("");
  const valid = EMAIL_PATTERN.test(to.trim());

  const run = () => {
    if (!ready || !valid || send.isPending) return;
    send.mutate(
      { to: to.trim() },
      {
        onSuccess: () => toast.success(t("integrations.testSent", { to: to.trim() })),
        onError: (failure) => {
          const reason = failure instanceof ApiError ? failure.details?.reason : undefined;
          toast.error(
            typeof reason === "string"
              ? t("integrations.testFailed", { reason: explainMailFailure(reason, t) })
              : errorMessage(failure),
          );
        },
      },
    );
  };

  return (
    <>
      <Divider sx={{ my: 3 }} />
      <Typography fontWeight={600} gutterBottom>
        {t("integrations.testTitle")}
      </Typography>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems={{ sm: "flex-start" }}>
        <TextField
          value={to}
          onChange={(event) => setTo(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              run();
            }
          }}
          placeholder="name@example.com"
          aria-label={t("integrations.testTitle")}
          helperText={ready ? t("integrations.testHelp") : t("integrations.testSaveFirst")}
          fullWidth
          slotProps={{ htmlInput: { dir: "ltr", inputMode: "email", spellCheck: false } }}
        />
        <Button
          type="button"
          variant="outlined"
          startIcon={<SendRounded sx={{ transform: "scaleX(-1)" }} />}
          disabled={!ready || !valid || send.isPending}
          onClick={run}
          sx={{ flexShrink: 0, height: 56 }}
        >
          {t("integrations.testSend")}
        </Button>
      </Stack>
    </>
  );
}
