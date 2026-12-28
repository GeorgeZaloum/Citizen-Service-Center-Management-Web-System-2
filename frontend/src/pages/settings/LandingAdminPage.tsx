import EditRounded from "@mui/icons-material/EditOutlined";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import CircularProgress from "@mui/material/CircularProgress";
import Divider from "@mui/material/Divider";
import IconButton from "@mui/material/IconButton";
import MenuItem from "@mui/material/MenuItem";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import { ErrorState } from "@/components/common/ErrorState";
import { FormDialog } from "@/components/common/FormDialog";
import { PageHeader } from "@/components/common/PageHeader";
import { useActiveDepartments } from "@/features/departments/hooks";
import {
  getFeaturedDepartments,
  getGovernorate,
  listGovernorates,
  setFeaturedDepartments,
  updateGovernorate,
  uploadGovernorateImage,
} from "@/features/regions/api";
import type { GovernorateSummary } from "@/features/regions/types";
import { usePlaceNames } from "@/features/regions/use-place-names";
import { tx } from "@/lib/data-text";
import { errorMessage } from "@/lib/error-messages";
import { toast } from "@/lib/toast";

/**
 * The landing page's content (professor's note 9): the System Administrator chooses up to three
 * featured departments, and edits each governorate's texts (Arabic and English) and photo.
 */
export default function LandingAdminPage() {
  const { t } = useTranslation("admin");
  return (
    <>
      <PageHeader title={t("landing.title")} description={t("landing.subtitle")} />
      <Stack spacing={3}>
        <FeaturedCard />
        <GovernoratesCard />
      </Stack>
    </>
  );
}

function FeaturedCard() {
  const { t } = useTranslation("admin");
  const client = useQueryClient();
  const departments = useActiveDepartments();
  const featured = useQuery({ queryKey: ["departments", "featured"], queryFn: getFeaturedDepartments });
  const [slots, setSlots] = useState<(number | "")[]>(["", "", ""]);
  useEffect(() => {
    if (featured.data) {
      const ordered = [...featured.data].sort((a, b) => (a.featured_order ?? 9) - (b.featured_order ?? 9));
      setSlots([0, 1, 2].map((index) => ordered[index]?.id ?? ""));
    }
  }, [featured.data]);
  const save = useMutation({
    mutationFn: () => setFeaturedDepartments(slots.filter((id): id is number => id !== "")),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["departments"] });
      void client.invalidateQueries({ queryKey: ["catalog"] });
      toast.success(t("landing.featuredSaved"));
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const options = departments.data?.items ?? [];
  return (
    <Card>
      <CardContent
        component="form"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        <Typography variant="h6" component="h2" gutterBottom>
          {t("landing.featured")}
        </Typography>
        {featured.isError ? (
          <ErrorState onRetry={() => void featured.refetch()} />
        ) : (
          <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" } }}>
            {slots.map((value, index) => (
              <TextField
                key={index}
                select
                label={`${index + 1}`}
                value={options.some((department) => department.id === value) ? value : ""}
                onChange={(event) =>
                  setSlots((current) =>
                    current.map((item, i) =>
                      i === index ? (event.target.value ? Number(event.target.value) : "") : item,
                    ),
                  )
                }
              >
                <MenuItem value="">—</MenuItem>
                {options
                  .filter((department) => department.id === value || !slots.includes(department.id))
                  .map((department) => (
                    <MenuItem key={department.id} value={department.id}>
                      {tx(department)}
                    </MenuItem>
                  ))}
              </TextField>
            ))}
          </Box>
        )}
        <Box sx={{ display: "flex", justifyContent: "flex-end", mt: 2 }}>
          <Button type="submit" variant="contained" disabled={save.isPending || !featured.data}>
            {t("landing.save")}
          </Button>
        </Box>
      </CardContent>
    </Card>
  );
}

function GovernoratesCard() {
  const { t } = useTranslation("admin");
  const names = usePlaceNames();
  const governorates = useQuery({ queryKey: ["governorates"], queryFn: listGovernorates });
  const [editing, setEditing] = useState<GovernorateSummary | null>(null);
  return (
    <Card>
      <CardContent>
        <Typography variant="h6" component="h2" gutterBottom>
          {t("landing.governorates")}
        </Typography>
        {governorates.isError ? (
          <ErrorState onRetry={() => void governorates.refetch()} />
        ) : !governorates.data ? (
          <Skeleton variant="rounded" height={240} />
        ) : (
          <Stack divider={<Divider flexItem />}>
            {governorates.data.map((governorate) => (
              <Stack key={governorate.slug} direction="row" spacing={2} alignItems="center" sx={{ py: 1.25 }}>
                {governorate.image_url ? (
                  <Box
                    component="img"
                    src={governorate.image_url}
                    alt=""
                    sx={{ width: 72, height: 48, objectFit: "cover", borderRadius: 1, flexShrink: 0 }}
                  />
                ) : (
                  <Box
                    sx={{ width: 72, height: 48, borderRadius: 1, bgcolor: "action.hover", flexShrink: 0 }}
                  />
                )}
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography fontWeight={600}>
                    {names.governorate(governorate.slug, governorate.name)}
                  </Typography>
                  <Typography variant="body2" color="text.secondary" noWrap>
                    {tx(governorate, "summary")}
                  </Typography>
                </Box>
                <IconButton aria-label={t("landing.edit")} onClick={() => setEditing(governorate)}>
                  <EditRounded />
                </IconButton>
              </Stack>
            ))}
          </Stack>
        )}
      </CardContent>
      {editing && (
        <GovernorateDialog slug={editing.slug} name={editing.name} onClose={() => setEditing(null)} />
      )}
    </Card>
  );
}

function GovernorateDialog({ slug, name, onClose }: { slug: string; name: string; onClose: () => void }) {
  const { t } = useTranslation("admin");
  const client = useQueryClient();
  const detail = useQuery({ queryKey: ["governorate", slug], queryFn: () => getGovernorate(slug) });
  const [values, setValues] = useState({ summary: "", article: "", summary_en: "", article_en: "" });
  const [photo, setPhoto] = useState<File | null>(null);
  const [credit, setCredit] = useState({ image_author: "", image_license: "", image_source_url: "" });
  useEffect(() => {
    if (detail.data)
      setValues({
        summary: detail.data.summary,
        article: detail.data.article,
        summary_en: detail.data.summary_en ?? "",
        article_en: detail.data.article_en ?? "",
      });
  }, [detail.data]);
  const save = useMutation({
    mutationFn: async () => {
      const original = detail.data;
      const input: Record<string, string> = {};
      for (const key of ["summary", "article", "summary_en", "article_en"] as const) {
        const before = key.endsWith("_en")
          ? ((original?.[key] as string | undefined) ?? "")
          : (original?.[key] ?? "");
        if (values[key] !== before) input[key] = values[key];
      }
      if (Object.keys(input).length) await updateGovernorate(slug, input);
      if (photo) await uploadGovernorateImage(slug, photo, credit);
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["governorates"] });
      void client.invalidateQueries({ queryKey: ["governorate", slug] });
      toast.success(t("landing.saved"));
      onClose();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const set = (key: keyof typeof values) => (event: { target: { value: string } }) =>
    setValues((current) => ({ ...current, [key]: event.target.value }));
  return (
    <FormDialog
      open
      title={name}
      loading={save.isPending}
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        save.mutate();
      }}
      onClose={onClose}
      maxWidth="md"
    >
      {!detail.data ? (
        <CircularProgress size={24} />
      ) : (
        <Stack spacing={2}>
          <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" } }}>
            <TextField
              label={t("landing.summary")}
              value={values.summary}
              onChange={set("summary")}
              multiline
              minRows={2}
            />
            <TextField
              label={t("landing.summaryEn")}
              value={values.summary_en}
              onChange={set("summary_en")}
              multiline
              minRows={2}
              slotProps={{ htmlInput: { dir: "ltr" } }}
            />
            <TextField
              label={t("landing.article")}
              value={values.article}
              onChange={set("article")}
              multiline
              minRows={8}
            />
            <TextField
              label={t("landing.articleEn")}
              value={values.article_en}
              onChange={set("article_en")}
              multiline
              minRows={8}
              slotProps={{ htmlInput: { dir: "ltr" } }}
            />
          </Box>
          <Divider />
          <Typography fontWeight={600}>{t("landing.photo")}</Typography>
          <Button component="label" variant="outlined" sx={{ alignSelf: "flex-start" }}>
            {photo ? photo.name : t("landing.photo")}
            <input
              hidden
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => setPhoto(event.target.files?.[0] ?? null)}
            />
          </Button>
          {photo && (
            <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" } }}>
              {(["image_author", "image_license", "image_source_url"] as const).map((key) => (
                <TextField
                  key={key}
                  required
                  label={t(
                    `landing.${key === "image_author" ? "author" : key === "image_license" ? "license" : "source"}`,
                  )}
                  value={credit[key]}
                  onChange={(event) => setCredit((current) => ({ ...current, [key]: event.target.value }))}
                  slotProps={{ htmlInput: { dir: "ltr" } }}
                />
              ))}
            </Box>
          )}
        </Stack>
      )}
    </FormDialog>
  );
}
