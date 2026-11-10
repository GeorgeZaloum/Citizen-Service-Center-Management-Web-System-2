import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormHelperText from "@mui/material/FormHelperText";
import FormLabel from "@mui/material/FormLabel";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import Rating from "@mui/material/Rating";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import type { CitizenRequestDetail, ComplaintSubject } from "@/api/contracts";
import { ApiError } from "@/api/errors";
import { FormDialog } from "@/components/common/FormDialog";
import {
  useComplaintOptions,
  useMyRating,
  useRateRequest,
  useSubmitComplaint,
} from "@/features/feedback/hooks";
import { errorMessage, fieldErrorMessages } from "@/lib/error-messages";
import { toast } from "@/lib/toast";

import { Section } from "./RequestParts";

/** UC-55: the form on a completed request, or the saved rating read-only. The employee's name is never shown. */
export function RatingSection({ request }: { request: CitizenRequestDetail }) {
  const { t } = useTranslation("feedback");
  const state = useMyRating(request.id, request.status === "COMPLETED");
  const rate = useRateRequest(request.id);
  const [serviceScore, setServiceScore] = useState<number | null>(null);
  const [employeeScore, setEmployeeScore] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  if (request.status !== "COMPLETED" || !state.data) return null;
  const saved = state.data.rating;
  if (saved) {
    return (
      <Section title={t("rating.saved")}>
        <Stack spacing={1.5}>
          <ScoreLine label={t("rating.serviceScore")} value={saved.service_score} />
          <ScoreLine label={t("rating.employeeScore")} value={saved.employee_score} />
          {saved.comment && <Typography sx={{ whiteSpace: "pre-wrap" }}>{saved.comment}</Typography>}
        </Stack>
      </Section>
    );
  }
  if (!state.data.available) return null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const missing: Record<string, string> = {};
    if (!serviceScore) missing.service_score = t("rating.scoreRequired");
    if (!employeeScore) missing.employee_score = t("rating.scoreRequired");
    setErrors(missing);
    if (Object.keys(missing).length) return;
    rate.mutate(
      { service_score: serviceScore ?? 0, employee_score: employeeScore ?? 0, comment },
      {
        onSuccess: () => toast.success(t("rating.thanks")),
        onError: (error) => {
          if (error instanceof ApiError && error.hasFieldErrors) setErrors(fieldErrorMessages(error));
          else toast.error(errorMessage(error));
        },
      },
    );
  };

  return (
    <Section title={t("rating.title")} hint={t("rating.hint")}>
      <Box component="form" noValidate onSubmit={submit}>
        <Stack spacing={2}>
          <ScoreInput
            label={t("rating.serviceScore")}
            value={serviceScore}
            onChange={setServiceScore}
            error={errors.service_score}
          />
          <ScoreInput
            label={t("rating.employeeScore")}
            value={employeeScore}
            onChange={setEmployeeScore}
            error={errors.employee_score}
          />
          <TextField
            label={t("rating.comment")}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            multiline
            minRows={2}
            error={!!errors.comment}
            helperText={errors.comment ?? t("rating.commentHelp")}
            slotProps={{ htmlInput: { maxLength: 500 } }}
          />
          <Box>
            <Button type="submit" variant="contained" disabled={rate.isPending}>
              {t("rating.submit")}
            </Button>
          </Box>
        </Stack>
      </Box>
    </Section>
  );
}

function ScoreInput({
  label,
  value,
  onChange,
  error,
}: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  error?: string;
}) {
  return (
    <FormControl error={!!error}>
      <FormLabel>{label}</FormLabel>
      <Rating value={value} onChange={(_, next) => onChange(next)} size="large" />
      {error && <FormHelperText>{error}</FormHelperText>}
    </FormControl>
  );
}

function ScoreLine({ label, value }: { label: string; value: number }) {
  const { t } = useTranslation("feedback");
  return (
    <Box>
      <Typography variant="body2" color="text.secondary">
        {label}
      </Typography>
      <Stack direction="row" spacing={1} alignItems="center">
        <Rating value={value} readOnly />
        <Typography variant="body2">{t("rating.outOf", { score: value })}</Typography>
      </Stack>
    </Box>
  );
}

/** UC-56: the citizen chooses the subject by role (no staff names) and writes the complaint. */
export function ComplaintDialog({
  request,
  open,
  onClose,
}: {
  request: CitizenRequestDetail;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation("feedback");
  const navigate = useNavigate();
  const options = useComplaintOptions(request.id, open);
  const submitComplaint = useSubmitComplaint();
  const [subject, setSubject] = useState<ComplaintSubject | "">("");
  const [text, setText] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const subjects = options.data?.subjects ?? [];
  const anyAvailable = subjects.some((item) => item.available);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setErrors({});
    submitComplaint.mutate(
      { request_id: request.id, subject_type: subject, text },
      {
        onSuccess: (complaint) => {
          toast.success(t("complain.sent", { number: complaint.number }));
          onClose();
          navigate(`/citizen/complaints/${complaint.id}`);
        },
        onError: (error) => {
          if (error instanceof ApiError && error.hasFieldErrors) setErrors(fieldErrorMessages(error));
          else toast.error(errorMessage(error));
        },
      },
    );
  };

  return (
    <FormDialog
      open={open}
      title={t("complain.title", { reference: request.reference_number })}
      submitLabel={t("complain.submit")}
      loading={submitComplaint.isPending}
      onSubmit={submit}
      onClose={onClose}
    >
      <Stack spacing={2}>
        <Alert severity="info">{t("complain.hint")}</Alert>
        {options.data && !anyAvailable && <Alert severity="warning">{t("complain.noneAvailable")}</Alert>}
        <FormControl error={!!errors.subject_type}>
          <FormLabel>{t("complain.subject")}</FormLabel>
          <RadioGroup
            value={subject}
            onChange={(event) => setSubject(event.target.value as ComplaintSubject)}
          >
            {subjects.map((item) => (
              <FormControlLabel
                key={item.subject_type}
                value={item.subject_type}
                disabled={!item.available}
                control={<Radio />}
                label={
                  <span>
                    {t(`subject.${item.subject_type}`)}
                    {!item.available && (
                      <Typography component="span" variant="caption" color="text.secondary">
                        {" — "}
                        {item.active_complaint
                          ? t("complain.subjectActive", { number: item.active_complaint.number })
                          : t("complain.subjectUnavailable")}
                      </Typography>
                    )}
                  </span>
                }
              />
            ))}
          </RadioGroup>
          {errors.subject_type && <FormHelperText>{errors.subject_type}</FormHelperText>}
        </FormControl>
        <TextField
          label={t("complain.text")}
          value={text}
          onChange={(event) => setText(event.target.value)}
          multiline
          minRows={4}
          required
          error={!!errors.text}
          helperText={errors.text ?? t("complain.textHelp")}
          slotProps={{ htmlInput: { maxLength: 2000 } }}
        />
      </Stack>
    </FormDialog>
  );
}
