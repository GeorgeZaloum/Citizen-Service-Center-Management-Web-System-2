import AddRounded from "@mui/icons-material/AddOutlined";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineOutlined";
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
  listRegions,
  setFeaturedDepartments,
  updateGovernorate,
  updateRegion,
  uploadGovernorateImage,
} from "@/features/regions/api";
import { regionKeys } from "@/features/regions/hooks";
import { BLANK, landmarkChanges, MAX_LANDMARKS, type LandmarkRow } from "@/features/regions/landmarks";
import type { GovernorateSummary, Landmark, Region } from "@/features/regions/types";
import { usePlaceNames } from "@/features/regions/use-place-names";
import { tx } from "@/lib/data-text";
import { errorMessage } from "@/lib/error-messages";
import { toast } from "@/lib/toast";

/**
 * The landing page's content (professor's note 9): the System Administrator chooses up to three
 * featured departments, and edits the regions' descriptions and each governorate's texts, landmarks and photo
 * (Arabic and English).
 */
export default function LandingAdminPage() {
  const { t } = useTranslation("admin");
  return (
    <>
      <PageHeader title={t("landing.title")} description={t("landing.subtitle")} />
      <Stack spacing={3}>
        <FeaturedCard />
        <RegionsCard />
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

function RegionsCard() {
  const { t } = useTranslation("admin");
  const names = usePlaceNames();
  const regions = useQuery({ queryKey: regionKeys.regions, queryFn: listRegions });
  const [editing, setEditing] = useState<Region | null>(null);
  return (
    <Card>
      <CardContent>
        <Typography variant="h6" component="h2" gutterBottom>
          {t("landing.regions")}
        </Typography>
        {regions.isError ? (
          <ErrorState onRetry={() => void regions.refetch()} />
        ) : !regions.data ? (
          <Skeleton variant="rounded" height={160} />
        ) : (
          <Stack divider={<Divider flexItem />}>
            {regions.data.map((region) => (
              <Stack key={region.slug} direction="row" spacing={2} alignItems="center" sx={{ py: 1.25 }}>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography fontWeight={600}>{names.region(region.slug, region.name)}</Typography>
                  <Typography variant="body2" color="text.secondary" noWrap>
                    {tx(region, "description")}
                  </Typography>
                </Box>
                <IconButton
                  aria-label={`${t("landing.edit")}: ${names.region(region.slug, region.name)}`}
                  onClick={() => setEditing(region)}
                >
                  <EditRounded />
                </IconButton>
              </Stack>
            ))}
          </Stack>
        )}
      </CardContent>
      {editing && <RegionDialog region={editing} onClose={() => setEditing(null)} />}
    </Card>
  );
}

function RegionDialog({ region, onClose }: { region: Region; onClose: () => void }) {
  const { t } = useTranslation("admin");
  const names = usePlaceNames();
  const client = useQueryClient();
  const [arabic, setArabic] = useState(region.description);
  const [english, setEnglish] = useState(region.description_en ?? "");
  const save = useMutation({
    mutationFn: () =>
      updateRegion(region.slug, {
        ...(arabic !== region.description ? { description: arabic } : {}),
        ...(english !== (region.description_en ?? "") ? { description_en: english } : {}),
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: regionKeys.regions });
      toast.success(t("landing.regionSaved"));
      onClose();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <FormDialog
      open
      title={names.region(region.slug, region.name)}
      loading={save.isPending}
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        save.mutate();
      }}
      onClose={onClose}
      maxWidth="md"
    >
      <Box sx={{ display: "grid", gap: 2, pt: 1, gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" } }}>
        <TextField
          required
          label={t("landing.regionText")}
          value={arabic}
          onChange={(event) => setArabic(event.target.value)}
          multiline
          minRows={3}
          slotProps={{ htmlInput: { maxLength: 300 } }}
        />
        <TextField
          label={t("landing.regionTextEn")}
          value={english}
          onChange={(event) => setEnglish(event.target.value)}
          helperText={t("landing.englishHint")}
          multiline
          minRows={3}
          slotProps={{ htmlInput: { dir: "ltr", maxLength: 400 } }}
        />
      </Box>
    </FormDialog>
  );
}

function GovernoratesCard() {
  const { t } = useTranslation("admin");
  const names = usePlaceNames();
  const governorates = useQuery({ queryKey: regionKeys.governorates, queryFn: listGovernorates });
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

function LandmarksEditor({
  rows,
  onChange,
}: {
  rows: LandmarkRow[];
  onChange: (rows: LandmarkRow[]) => void;
}) {
  const { t } = useTranslation("admin");
  const set = (index: number, side: "ar" | "en", key: keyof Landmark, value: string) =>
    onChange(rows.map((r, i) => (i === index ? { ...r, [side]: { ...r[side], [key]: value } } : r)));
  return (
    <Stack spacing={2}>
      <Typography fontWeight={600}>{t("landing.landmarks")}</Typography>
      {rows.map((row, index) => (
        <Stack key={index} direction="row" spacing={1} alignItems="flex-start">
          <Box sx={{ flex: 1, display: "grid", gap: 1.5, gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" } }}>
            {(["name", "description"] as const).flatMap((key) =>
              (["ar", "en"] as const).map((side) => (
                <TextField
                  key={`${key}-${side}`}
                  size="small"
                  required={side === "ar"}
                  multiline={key === "description"}
                  label={t(`landing.landmark_${key}_${side}`)}
                  value={row[side][key]}
                  onChange={(event) => set(index, side, key, event.target.value)}
                  slotProps={{
                    htmlInput: {
                      maxLength: key === "name" ? 120 : 500,
                      ...(side === "en" ? { dir: "ltr" } : {}),
                    },
                  }}
                />
              )),
            )}
          </Box>
          <IconButton
            aria-label={`${t("landing.landmarkRemove")}: ${row.ar.name}`}
            onClick={() => onChange(rows.filter((_, i) => i !== index))}
          >
            <DeleteOutlineRounded />
          </IconButton>
        </Stack>
      ))}
      <Button
        variant="outlined"
        startIcon={<AddRounded />}
        disabled={rows.length >= MAX_LANDMARKS}
        onClick={() => onChange([...rows, { ar: BLANK, en: BLANK }])}
        sx={{ alignSelf: "flex-start" }}
      >
        {t("landing.landmarkAdd")}
      </Button>
    </Stack>
  );
}

function GovernorateDialog({ slug, name, onClose }: { slug: string; name: string; onClose: () => void }) {
  const { t } = useTranslation("admin");
  const client = useQueryClient();
  const detail = useQuery({ queryKey: regionKeys.governorate(slug), queryFn: () => getGovernorate(slug) });
  const [values, setValues] = useState({ summary: "", article: "", summary_en: "", article_en: "" });
  const [landmarks, setLandmarks] = useState<LandmarkRow[]>([]);
  const [photo, setPhoto] = useState<File | null>(null);
  const [credit, setCredit] = useState({ image_author: "", image_license: "", image_source_url: "" });
  useEffect(() => {
    if (!detail.data) return;
    const english = detail.data.landmarks_en ?? [];
    setLandmarks(
      detail.data.landmarks.map((ar, index) => {
        const en = english[index] ?? BLANK;
        return { ar, en, was: { ar, en } };
      }),
    );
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
      const input: Parameters<typeof updateGovernorate>[1] = landmarkChanges(
        landmarks,
        original?.landmarks.length ?? 0,
      );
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
      // The regions' key begins every other one: the public pages show the new text at once.
      void client.invalidateQueries({ queryKey: regionKeys.regions });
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
          <LandmarksEditor rows={landmarks} onChange={setLandmarks} />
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
