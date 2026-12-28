import AddRounded from "@mui/icons-material/AddOutlined";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineOutlined";
import EditRounded from "@mui/icons-material/EditOutlined";
import ImageRounded from "@mui/icons-material/ImageOutlined";
import ListAltRounded from "@mui/icons-material/ListAltOutlined";
import TranslateRounded from "@mui/icons-material/TranslateOutlined";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardActions from "@mui/material/CardActions";
import CardContent from "@mui/material/CardContent";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import MenuItem from "@mui/material/MenuItem";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import type { StampEmblem, StampTypeAdmin } from "@/api/contracts";
import { ApiError } from "@/api/errors";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { ErrorState } from "@/components/common/ErrorState";
import { FormDialog } from "@/components/common/FormDialog";
import { PageHeader } from "@/components/common/PageHeader";
import { StampImage } from "@/components/services/StampImage";
import { previewTranslation } from "@/features/services/api";
import {
  useCreateStampType,
  useDeleteStampType,
  useRemoveStampImage,
  useSetStampTypeActive,
  useStampTypes,
  useStampUsage,
  useUpdateStampType,
  useUploadStampImage,
} from "@/features/services/hooks";
import { tx } from "@/lib/data-text";
import { errorMessage, fieldErrorMessages } from "@/lib/error-messages";
import { formatMoney, formatNumber } from "@/lib/format";
import { toast } from "@/lib/toast";
import { toLatinDigits } from "@/lib/validators";

const EMBLEMS: StampEmblem[] = ["eagle", "crescent", "star", "tower", "scales", "shield", "book", "column"];
const PALETTE = [
  "#0B5D3B",
  "#1A9FB0",
  "#2F8FD0",
  "#1F3864",
  "#33415C",
  "#B3261E",
  "#C2185B",
  "#7A4B1E",
  "#2E7D32",
];

interface Values {
  name: string;
  name_en: string;
  description: string;
  description_en: string;
  price: string;
  color: string;
  emblem: StampEmblem;
}

const EMPTY: Values = {
  name: "",
  name_en: "",
  description: "",
  description_en: "",
  price: "",
  color: PALETTE[0],
  emblem: "eagle",
};

function valuesOf(stamp: StampTypeAdmin): Values {
  return {
    name: stamp.name,
    name_en: stamp.name_en ?? "",
    description: stamp.description ?? "",
    description_en: stamp.description_en ?? "",
    price: String(stamp.price),
    color: stamp.color ?? PALETTE[0],
    emblem: (stamp.emblem ?? "eagle") as StampEmblem,
  };
}

/**
 * The System Administrator's stamp kinds (2026-12-10): the system is the reference for the stamps,
 * since no official list of the stamps of each transaction is published. Each kind has its photo
 * (or a drawing), Arabic and English names and a price; Department Managers choose from the active
 * kinds and set the quantity per service.
 */
export default function StampsPage() {
  const { t } = useTranslation("services");
  const stamps = useStampTypes();
  const [editing, setEditing] = useState<StampTypeAdmin | "new" | null>(null);
  const [usageOf, setUsageOf] = useState<StampTypeAdmin | null>(null);
  const [deleting, setDeleting] = useState<StampTypeAdmin | null>(null);
  const setActive = useSetStampTypeActive();
  const remove = useDeleteStampType();

  const kinds = (stamps.data ?? []) as StampTypeAdmin[];

  return (
    <>
      <PageHeader
        title={t("stampAdmin.title")}
        description={t("stampAdmin.subtitle")}
        actions={
          <Button variant="contained" startIcon={<AddRounded />} onClick={() => setEditing("new")}>
            {t("stampAdmin.add")}
          </Button>
        }
      />
      {stamps.isError ? (
        <ErrorState onRetry={() => void stamps.refetch()} />
      ) : (
        <Box
          sx={{
            display: "grid",
            gap: 2,
            gridTemplateColumns: {
              xs: "1fr",
              sm: "repeat(2, 1fr)",
              lg: "repeat(3, 1fr)",
              xl: "repeat(4, 1fr)",
            },
          }}
        >
          {stamps.isPending &&
            Array.from({ length: 6 }, (_, index) => <Skeleton key={index} variant="rounded" height={260} />)}
          {kinds.map((stamp) => (
            <Card
              key={stamp.id}
              variant="outlined"
              sx={{ display: "flex", flexDirection: "column", opacity: stamp.is_active ? 1 : 0.65 }}
            >
              <CardContent sx={{ display: "flex", gap: 2, flex: 1 }}>
                <Box
                  sx={{
                    flexShrink: 0,
                    ["--stamp-bg" as string]: "var(--mui-palette-background-paper, #fff)",
                  }}
                >
                  <StampImage
                    code={stamp.code}
                    name={tx(stamp)}
                    price={stamp.price}
                    width={92}
                    imageUrl={stamp.image_url}
                    color={stamp.color}
                    emblem={stamp.emblem}
                  />
                </Box>
                <Box sx={{ minWidth: 0 }}>
                  <Typography fontWeight={700}>{stamp.name}</Typography>
                  <Typography variant="body2" color="text.secondary" dir="ltr" sx={{ textAlign: "start" }}>
                    {stamp.name_en || "—"}
                  </Typography>
                  <Typography variant="h6" component="p" sx={{ mt: 1 }}>
                    {formatMoney(stamp.price)}
                  </Typography>
                  <Stack direction="row" spacing={0.75} sx={{ mt: 1, flexWrap: "wrap", rowGap: 0.75 }}>
                    <Chip
                      size="small"
                      color={stamp.is_active ? "success" : "default"}
                      label={stamp.is_active ? t("stampAdmin.active") : t("stampAdmin.inactive")}
                    />
                    <Chip
                      size="small"
                      variant="outlined"
                      label={
                        stamp.service_count
                          ? t("stampAdmin.inUse", {
                              count: stamp.service_count,
                              active: formatNumber(stamp.active_service_count),
                            })
                          : t("stampAdmin.unused")
                      }
                    />
                    {!stamp.image_url && (
                      <Chip size="small" variant="outlined" label={t("stampAdmin.noPhoto")} />
                    )}
                  </Stack>
                  {tx(stamp, "description") && (
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                      {tx(stamp, "description")}
                    </Typography>
                  )}
                </Box>
              </CardContent>
              <CardActions sx={{ justifyContent: "space-between", px: 2, pb: 1.5 }}>
                <Tooltip title={t("stampAdmin.deactivateHint")}>
                  <Stack direction="row" alignItems="center">
                    <Switch
                      checked={stamp.is_active}
                      disabled={setActive.isPending}
                      onChange={(event) =>
                        setActive.mutate(
                          { id: stamp.id, isActive: event.target.checked },
                          {
                            onSuccess: () => toast.success(t("stampAdmin.statusSaved")),
                            onError: (error) => toast.error(errorMessage(error)),
                          },
                        )
                      }
                      slotProps={{ input: { "aria-label": t("stampAdmin.active") } }}
                    />
                    <Typography variant="body2">
                      {stamp.is_active ? t("stampAdmin.deactivate") : t("stampAdmin.activate")}
                    </Typography>
                  </Stack>
                </Tooltip>
                <Box>
                  <IconButton
                    aria-label={t("stampAdmin.usageTitle", { name: tx(stamp) })}
                    onClick={() => setUsageOf(stamp)}
                  >
                    <ListAltRounded />
                  </IconButton>
                  <IconButton aria-label={t("stampAdmin.edit")} onClick={() => setEditing(stamp)}>
                    <EditRounded />
                  </IconButton>
                  {!stamp.service_count && (
                    <IconButton
                      color="error"
                      aria-label={t("stampAdmin.delete")}
                      onClick={() => setDeleting(stamp)}
                    >
                      <DeleteOutlineRounded />
                    </IconButton>
                  )}
                </Box>
              </CardActions>
            </Card>
          ))}
        </Box>
      )}

      {editing && <StampDialog stamp={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      <UsageDialog stamp={usageOf} onClose={() => setUsageOf(null)} />
      <ConfirmDialog
        open={!!deleting}
        title={t("stampAdmin.delete")}
        tone="danger"
        confirmLabel={t("stampAdmin.delete")}
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() =>
          deleting &&
          remove.mutate(deleting.id, {
            onSuccess: () => {
              toast.success(t("stampAdmin.deleted"));
              setDeleting(null);
            },
            onError: (error) => toast.error(errorMessage(error)),
          })
        }
      >
        <Typography>{deleting && t("stampAdmin.deleteConfirm", { name: deleting.name })}</Typography>
      </ConfirmDialog>
    </>
  );
}

function StampDialog({ stamp, onClose }: { stamp: StampTypeAdmin | null; onClose: () => void }) {
  const { t } = useTranslation("services");
  const [values, setValues] = useState<Values>(stamp ? valuesOf(stamp) : EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmPrice, setConfirmPrice] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(stamp?.image_url ?? null);
  const fileInput = useRef<HTMLInputElement>(null);
  const create = useCreateStampType();
  const update = useUpdateStampType();
  const upload = useUploadStampImage();
  const removePhoto = useRemoveStampImage();
  const saving = create.isPending || update.isPending || upload.isPending || removePhoto.isPending;

  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const set = (key: keyof Values) => (event: { target: { value: string } }) =>
    setValues((current) => ({ ...current, [key]: event.target.value }));

  const suggest = async () => {
    setTranslating(true);
    try {
      const result = await previewTranslation([values.name, values.description]);
      setValues((current) => ({
        ...current,
        name_en: result.translations[0] || current.name_en,
        description_en: result.translations[1] || current.description_en,
      }));
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setTranslating(false);
    }
  };

  const price = Number(toLatinDigits(values.price));
  const priceChanged = !!stamp && price !== stamp.price && stamp.service_count > 0;

  const save = async () => {
    const body = {
      name: values.name.trim(),
      description: values.description.trim(),
      price,
      color: values.color,
      emblem: values.emblem,
      // An empty English is left out, so the server translates it.
      ...(values.name_en.trim() ? { name_en: values.name_en.trim() } : {}),
      ...(values.description_en.trim() ? { description_en: values.description_en.trim() } : {}),
    };
    try {
      let saved: StampTypeAdmin;
      let repriced = 0;
      if (stamp) {
        const result = await update.mutateAsync({ id: stamp.id, input: body });
        saved = result.stamp_type;
        repriced = result.services_repriced ?? 0;
      } else {
        saved = await create.mutateAsync(body);
      }
      if (photo) await upload.mutateAsync({ id: saved.id, file: photo });
      else if (stamp?.image_url && !photoUrl) await removePhoto.mutateAsync(saved.id);
      toast.success(
        repriced
          ? t("stampAdmin.repriced", { count: repriced })
          : stamp
            ? t("stampAdmin.updated")
            : t("stampAdmin.created"),
      );
      onClose();
    } catch (error) {
      setConfirmPrice(false);
      if (error instanceof ApiError) setErrors(fieldErrorMessages(error));
      toast.error(errorMessage(error));
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const problems: Record<string, string> = {};
    if (values.name.trim().length < 2) problems.name = t("stampAdmin.name");
    if (!Number.isInteger(price) || price < 1) problems.price = t("stampAdmin.price");
    setErrors(problems);
    if (Object.keys(problems).length) return;
    if (priceChanged) setConfirmPrice(true);
    else void save();
  };

  return (
    <>
      <FormDialog
        open
        title={stamp ? t("stampAdmin.edit") : t("stampAdmin.create")}
        submitLabel={stamp ? t("stampAdmin.save") : t("stampAdmin.create")}
        loading={saving}
        onSubmit={submit}
        onClose={onClose}
        maxWidth="md"
      >
        <Box sx={{ display: "grid", gap: 3, gridTemplateColumns: { xs: "1fr", md: "180px 1fr" } }}>
          <Stack alignItems="center" spacing={1.5}>
            <Box sx={{ ["--stamp-bg" as string]: "var(--mui-palette-background-paper, #fff)" }}>
              <StampImage
                code={stamp?.code ?? "NEW"}
                name={values.name || "—"}
                price={price || 0}
                width={140}
                imageUrl={photoUrl}
                color={values.color}
                emblem={values.emblem}
              />
            </Box>
            <input
              ref={fileInput}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) setPhoto(file);
                event.target.value = "";
              }}
            />
            <Button size="small" startIcon={<ImageRounded />} onClick={() => fileInput.current?.click()}>
              {photoUrl ? t("stampAdmin.replacePhoto") : t("stampAdmin.uploadPhoto")}
            </Button>
            {photoUrl && (
              <Button
                size="small"
                color="inherit"
                onClick={() => {
                  setPhoto(null);
                  setPhotoUrl(null);
                }}
              >
                {t("stampAdmin.removePhoto")}
              </Button>
            )}
            <Typography variant="caption" color="text.secondary" textAlign="center">
              {t("stampAdmin.photoHint")}
            </Typography>
            {errors.image && <Alert severity="error">{errors.image}</Alert>}
          </Stack>

          <Stack spacing={2}>
            <TextField
              label={t("stampAdmin.name")}
              value={values.name}
              onChange={set("name")}
              required
              error={!!errors.name}
              helperText={errors.name}
              slotProps={{ htmlInput: { dir: "rtl", maxLength: 100 } }}
            />
            <TextField
              label={t("stampAdmin.price")}
              value={values.price}
              onChange={set("price")}
              required
              error={!!errors.price}
              helperText={errors.price}
              slotProps={{ htmlInput: { inputMode: "numeric", dir: "ltr" } }}
            />
            <TextField
              label={t("stampAdmin.description")}
              value={values.description}
              onChange={set("description")}
              multiline
              minRows={2}
              slotProps={{ htmlInput: { dir: "rtl", maxLength: 300 } }}
            />
            <Box sx={{ p: 2, borderRadius: 1, bgcolor: "action.hover" }}>
              <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.5 }}>
                <Typography fontWeight={600}>{t("translation.title")}</Typography>
                <Button
                  size="small"
                  startIcon={translating ? <CircularProgress size={16} /> : <TranslateRounded />}
                  disabled={translating || !values.name.trim()}
                  onClick={() => void suggest()}
                >
                  {translating ? t("translation.suggesting") : t("translation.suggest")}
                </Button>
              </Stack>
              <Stack spacing={2}>
                <TextField
                  label={t("stampAdmin.nameEn")}
                  value={values.name_en}
                  onChange={set("name_en")}
                  helperText={t("translation.auto")}
                  slotProps={{ htmlInput: { dir: "ltr", maxLength: 150 } }}
                />
                <TextField
                  label={t("stampAdmin.descriptionEn")}
                  value={values.description_en}
                  onChange={set("description_en")}
                  multiline
                  minRows={2}
                  slotProps={{ htmlInput: { dir: "ltr", maxLength: 400 } }}
                />
              </Stack>
            </Box>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField
                select
                label={t("stampAdmin.emblem")}
                value={values.emblem}
                onChange={set("emblem")}
                sx={{ minWidth: 180 }}
                helperText={t("stampAdmin.emblemHint")}
              >
                {EMBLEMS.map((emblem) => (
                  <MenuItem key={emblem} value={emblem}>
                    {t(`stampAdmin.emblems.${emblem}`)}
                  </MenuItem>
                ))}
              </TextField>
              <Box>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 0.75 }}>
                  {t("stampAdmin.color")}
                </Typography>
                <Stack direction="row" spacing={0.75} sx={{ flexWrap: "wrap", rowGap: 0.75 }}>
                  {PALETTE.map((color) => (
                    <Box
                      key={color}
                      component="button"
                      type="button"
                      aria-label={color}
                      aria-pressed={values.color === color}
                      onClick={() => setValues((current) => ({ ...current, color }))}
                      sx={{
                        width: 28,
                        height: 28,
                        borderRadius: "50%",
                        bgcolor: color,
                        cursor: "pointer",
                        border: 3,
                        borderColor: values.color === color ? "text.primary" : "transparent",
                        outlineOffset: 2,
                      }}
                    />
                  ))}
                </Stack>
              </Box>
            </Stack>
          </Stack>
        </Box>
      </FormDialog>
      <ConfirmDialog
        open={confirmPrice}
        title={t("stampAdmin.priceChangeTitle")}
        confirmLabel={t("stampAdmin.confirm")}
        loading={saving}
        onClose={() => setConfirmPrice(false)}
        onConfirm={() => void save()}
      >
        {stamp && (
          <Typography>
            {t("stampAdmin.priceChange", {
              name: stamp.name,
              price: formatNumber(price),
              old: formatNumber(stamp.price),
              count: stamp.service_count,
            })}
          </Typography>
        )}
      </ConfirmDialog>
    </>
  );
}

function UsageDialog({ stamp, onClose }: { stamp: StampTypeAdmin | null; onClose: () => void }) {
  const { t } = useTranslation("services");
  const usage = useStampUsage(stamp?.id ?? null);
  return (
    <Dialog open={!!stamp} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{stamp && t("stampAdmin.usageTitle", { name: tx(stamp) })}</DialogTitle>
      <DialogContent dividers>
        {usage.isPending ? (
          <CircularProgress size={24} />
        ) : !usage.data?.length ? (
          <Typography color="text.secondary">{t("stampAdmin.usageEmpty")}</Typography>
        ) : (
          <Stack spacing={1.25}>
            {usage.data.map((service) => (
              <Stack key={service.id} direction="row" justifyContent="space-between" spacing={2}>
                <Box>
                  <Typography fontWeight={600}>{tx(service)}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {service.department_name} · {t(`serviceStatus.${service.status}`)}
                  </Typography>
                </Box>
                <Typography>
                  {t("stampAdmin.quantity")}: {formatNumber(service.quantity)}
                </Typography>
              </Stack>
            ))}
          </Stack>
        )}
      </DialogContent>
    </Dialog>
  );
}
