import AttachFileRounded from "@mui/icons-material/AttachFileOutlined";
import CheckCircleRounded from "@mui/icons-material/CheckCircleOutlined";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineOutlined";
import OpenInNewRounded from "@mui/icons-material/OpenInNewOutlined";
import UploadFileRounded from "@mui/icons-material/UploadFileOutlined";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Divider from "@mui/material/Divider";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { FileType, FormAnswer, RequestCost } from "@/api/contracts";
import { InfoList } from "@/components/common/InfoList";
import { acceptOf, fileProblem } from "@/features/my-requests/files";
import { answerText, useMoney } from "@/features/my-requests/format";
import { formatDateTime } from "@/lib/format";
import { openProtected } from "@/lib/open-file";
import { tx } from "@/lib/data-text";
import { EagleLoader } from "@/components/eagle/EagleLoader";

/** A titled card, as on the employee's request page. */
export function Section({
  title,
  hint,
  action,
  children,
}: {
  title: string;
  hint?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
        <Stack direction="row" spacing={2} alignItems="flex-start" justifyContent="space-between">
          <Box>
            <Typography variant="h6" component="h2">
              {title}
            </Typography>
            {hint && (
              <Typography variant="body2" color="text.secondary">
                {hint}
              </Typography>
            )}
          </Box>
          {action}
        </Stack>
        <Box sx={{ mt: 2 }}>{children}</Box>
      </CardContent>
    </Card>
  );
}

export function PageLoader() {
  return (
    <Box sx={{ py: 10, display: "grid", placeItems: "center" }}>
      <EagleLoader size={88} />
    </Box>
  );
}

export function AnswersList({ answers }: { answers: FormAnswer[] }) {
  const { t } = useTranslation("requests");
  if (!answers.length) return <Typography color="text.secondary">{t("form.noFields")}</Typography>;
  return (
    <InfoList items={answers.map((answer) => ({ label: tx(answer, "label"), value: answerText(answer) }))} />
  );
}

/** FR-REQ-03: the fee, each stamp and the total of the request's version. */
export function CostBreakdown({ cost }: { cost: RequestCost }) {
  const { t } = useTranslation("requests");
  const money = useMoney();
  if (!cost.total) return <Typography color="text.secondary">{t("review.free")}</Typography>;
  const line = (label: string, value: number, strong = false) => (
    <Stack key={label} direction="row" justifyContent="space-between" sx={{ py: 0.75 }}>
      <Typography fontWeight={strong ? 700 : 400}>{label}</Typography>
      <Typography fontWeight={strong ? 700 : 500}>{money(value)}</Typography>
    </Stack>
  );
  return (
    <Box>
      {line(t("review.fee"), cost.fee)}
      {cost.stamps.map((stamp) =>
        line(t("review.stamp", { name: tx(stamp), quantity: stamp.quantity }), stamp.price * stamp.quantity),
      )}
      {cost.stamps.length > 1 && line(t("review.stampsTotal"), cost.stamp_value)}
      <Divider sx={{ my: 0.5 }} />
      {line(t("review.total"), cost.total, true)}
    </Box>
  );
}

interface FileSlotProps {
  name: string;
  description?: string;
  required?: boolean;
  allowedTypes: FileType[];
  maxSizeMb: number;
  /** The uploaded file, if any. */
  uploadedAt?: string | null;
  onOpen?: () => Promise<Blob>;
  /** Absent once the request is submitted: the file is then read-only. */
  onUpload?: (file: File) => Promise<unknown>;
  onRemove?: () => Promise<unknown>;
  error?: string;
}

/**
 * One document of the request (FR-REQ-02, FR-REQ-08): its limits, the uploaded file, and choose /
 * replace / remove. The type and size are checked before the upload; the server checks the content.
 */
export function FileSlot({
  name,
  description,
  required,
  allowedTypes,
  maxSizeMb,
  uploadedAt,
  onOpen,
  onUpload,
  onRemove,
  error,
}: FileSlotProps) {
  const { t } = useTranslation("requests");
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const uploaded = !!uploadedAt;
  const types = allowedTypes.join(" / ");

  const choose = async (file: File | undefined) => {
    if (!file || !onUpload) return;
    const check = fileProblem(file, allowedTypes, maxSizeMb);
    if (check) {
      setProblem(t(`files.${check}`, { types, size: maxSizeMb }));
      return;
    }
    setProblem("");
    setBusy(true);
    try {
      await onUpload(file);
    } finally {
      setBusy(false);
    }
  };

  const message = problem || error;
  return (
    <Box
      sx={{
        p: 2,
        border: 1,
        borderRadius: 1,
        borderColor: message ? "error.main" : uploaded ? "primary.light" : "divider",
        bgcolor: uploaded ? "sage.soft" : "transparent",
      }}
    >
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems={{ sm: "center" }}>
        <Box sx={{ color: uploaded ? "primary.main" : "text.secondary", display: "flex" }} aria-hidden="true">
          {uploaded ? <CheckCircleRounded /> : <AttachFileRounded />}
        </Box>
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: "wrap" }}>
            <Typography fontWeight={600}>{name}</Typography>
            {required !== undefined && (
              <Chip
                size="small"
                variant="outlined"
                label={t(required ? "form.required" : "form.optional")}
                color={required ? "warning" : "default"}
              />
            )}
          </Stack>
          {description && (
            <Typography variant="body2" color="text.secondary">
              {description}
            </Typography>
          )}
          <Typography variant="caption" color="text.secondary" component="p">
            {onUpload && `${t("files.limits", { types, size: maxSizeMb })} · `}
            {uploaded ? t("files.uploadedAt", { date: formatDateTime(uploadedAt) }) : t("files.notUploaded")}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
          {uploaded && onOpen && (
            <Button
              size="small"
              endIcon={<OpenInNewRounded fontSize="small" />}
              onClick={() => void openProtected(onOpen, t("files.openError"))}
            >
              {t("files.open")}
            </Button>
          )}
          {onUpload && (
            <Button
              size="small"
              variant={uploaded ? "text" : "contained"}
              startIcon={busy ? <CircularProgress size={16} /> : <UploadFileRounded />}
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              {busy ? t("files.uploading") : t(uploaded ? "files.replace" : "files.choose")}
            </Button>
          )}
          {uploaded && onRemove && (
            <Button
              size="small"
              color="error"
              startIcon={<DeleteOutlineRounded />}
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void onRemove().finally(() => setBusy(false));
              }}
            >
              {t("files.remove")}
            </Button>
          )}
        </Stack>
      </Stack>
      {message && (
        <Typography role="alert" variant="body2" color="error" sx={{ mt: 1 }}>
          {message}
        </Typography>
      )}
      <input
        ref={input}
        type="file"
        hidden
        accept={acceptOf(allowedTypes)}
        aria-label={t("files.choose")}
        onChange={(event) => {
          void choose(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
    </Box>
  );
}
