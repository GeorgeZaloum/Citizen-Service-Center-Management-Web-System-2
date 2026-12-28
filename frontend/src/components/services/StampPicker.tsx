import AddRounded from "@mui/icons-material/AddOutlined";
import CheckCircleRounded from "@mui/icons-material/CheckCircleOutlined";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineOutlined";
import RemoveRounded from "@mui/icons-material/RemoveOutlined";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import CircularProgress from "@mui/material/CircularProgress";
import Divider from "@mui/material/Divider";
import IconButton from "@mui/material/IconButton";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";

import type { StampChoice, StampType } from "@/api/contracts";
import { MAX_STAMP_QUANTITY } from "@/features/services/service-form";
import { tx } from "@/lib/data-text";
import { formatNumber } from "@/lib/format";
import { toLatinDigits } from "@/lib/validators";

import { StampImage } from "./StampImage";

interface StampPickerProps {
  stampTypes: StampType[] | undefined;
  value: StampChoice[];
  onChange: (value: StampChoice[]) => void;
  /** The service fee, to show the total cost as the stamps change. */
  fee: number;
  error?: string;
}

/**
 * FR-SRV-04: the manager clicks a stamp to add it, then sets how many with − / + or by typing.
 * Each kind has its own unit price; the stamp total and the service total update at once.
 */
export function StampPicker({ stampTypes, value, onChange, fee, error }: StampPickerProps) {
  const { t } = useTranslation("services");
  if (!stampTypes) {
    return (
      <Box sx={{ py: 3, display: "grid", placeItems: "center" }}>
        <CircularProgress size={24} />
      </Box>
    );
  }
  const byId = new Map(stampTypes.map((stamp) => [stamp.id, stamp]));
  const quantityOf = (id: number) => value.find((choice) => choice.stamp_type_id === id)?.quantity ?? 0;
  const setQuantity = (id: number, quantity: number) => {
    const clamped = Math.max(0, Math.min(MAX_STAMP_QUANTITY, Math.floor(quantity) || 0));
    // Kept in the order of the stamp kinds; a quantity of 0 removes the kind.
    onChange(
      stampTypes
        .map((stamp) => ({
          stamp_type_id: stamp.id,
          quantity: stamp.id === id ? clamped : quantityOf(stamp.id),
        }))
        .filter((choice) => choice.quantity > 0),
    );
  };
  const stampsTotal = value.reduce(
    (sum, choice) => sum + (byId.get(choice.stamp_type_id)?.price ?? 0) * choice.quantity,
    0,
  );

  return (
    <Box>
      <Typography fontWeight={600}>{t("stamps.title")}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        {t("stamps.hint")}
      </Typography>
      <Box
        role="group"
        aria-label={t("stamps.title")}
        sx={{
          display: "grid",
          gap: 1.5,
          gridTemplateColumns: "repeat(auto-fill, minmax(112px, 1fr))",
          mb: 2,
        }}
      >
        {stampTypes.map((stamp) => {
          const selected = quantityOf(stamp.id) > 0;
          return (
            <ButtonBase
              key={stamp.id}
              onClick={() => setQuantity(stamp.id, quantityOf(stamp.id) + 1)}
              aria-label={t("stamps.add", { name: tx(stamp) })}
              title={tx(stamp, "description") || undefined}
              sx={{
                position: "relative",
                flexDirection: "column",
                gap: 0.75,
                p: 1,
                borderRadius: 1,
                border: 2,
                borderColor: selected ? "primary.main" : "divider",
                bgcolor: selected ? "action.selected" : "background.paper",
                ["--stamp-bg" as string]: "var(--mui-palette-background-paper, #fff)",
              }}
            >
              <StampImage
                code={stamp.code}
                name={tx(stamp)}
                price={stamp.price}
                width={84}
                imageUrl={stamp.image_url}
                color={stamp.color}
                emblem={stamp.emblem}
              />
              {selected && (
                <Box
                  sx={{
                    position: "absolute",
                    top: 4,
                    insetInlineStart: 4,
                    bgcolor: "primary.main",
                    color: "primary.contrastText",
                    borderRadius: 5,
                    px: 0.75,
                    fontSize: "0.75rem",
                    fontWeight: 700,
                  }}
                >
                  × {formatNumber(quantityOf(stamp.id))}
                </Box>
              )}
            </ButtonBase>
          );
        })}
      </Box>

      {value.length > 0 && (
        <Stack
          spacing={1}
          divider={<Divider flexItem />}
          sx={{ border: 1, borderColor: "divider", borderRadius: 1, p: 1.5 }}
        >
          {value.map((choice) => {
            const stamp = byId.get(choice.stamp_type_id);
            if (!stamp) return null;
            return (
              <Stack
                key={stamp.id}
                direction="row"
                spacing={1.5}
                alignItems="center"
                sx={{ flexWrap: "wrap", rowGap: 1 }}
              >
                <CheckCircleRounded color="primary" fontSize="small" />
                <Box sx={{ flex: 1, minWidth: 140 }}>
                  <Typography fontWeight={600}>{tx(stamp)}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {t("stamps.unitPrice", { price: formatNumber(stamp.price) })}
                  </Typography>
                </Box>
                <Stack direction="row" alignItems="center" spacing={0.5}>
                  <IconButton
                    size="small"
                    onClick={() => setQuantity(stamp.id, choice.quantity - 1)}
                    aria-label={t("stamps.decrease", { name: tx(stamp) })}
                  >
                    <RemoveRounded fontSize="small" />
                  </IconButton>
                  <TextField
                    size="small"
                    value={choice.quantity}
                    onChange={(event) => setQuantity(stamp.id, Number(toLatinDigits(event.target.value)))}
                    sx={{ width: 64 }}
                    slotProps={{
                      htmlInput: {
                        inputMode: "numeric",
                        dir: "ltr",
                        style: { textAlign: "center" },
                        "aria-label": t("stamps.quantity", { name: tx(stamp) }),
                      },
                    }}
                  />
                  <IconButton
                    size="small"
                    onClick={() => setQuantity(stamp.id, choice.quantity + 1)}
                    disabled={choice.quantity >= MAX_STAMP_QUANTITY}
                    aria-label={t("stamps.increase", { name: tx(stamp) })}
                  >
                    <AddRounded fontSize="small" />
                  </IconButton>
                </Stack>
                <Typography sx={{ minWidth: 80, textAlign: "end" }} fontWeight={600}>
                  {t("money.amount", { amount: formatNumber(stamp.price * choice.quantity) })}
                </Typography>
                <IconButton
                  size="small"
                  color="error"
                  onClick={() => setQuantity(stamp.id, 0)}
                  aria-label={t("stamps.remove", { name: tx(stamp) })}
                >
                  <DeleteOutlineRounded fontSize="small" />
                </IconButton>
              </Stack>
            );
          })}
        </Stack>
      )}
      {error && (
        <Alert severity="error" sx={{ mt: 1.5 }}>
          {error}
        </Alert>
      )}
      <Box
        sx={{
          mt: 2,
          p: 1.5,
          borderRadius: 1,
          bgcolor: "action.hover",
          display: "grid",
          gridTemplateColumns: "1fr auto",
          rowGap: 0.5,
        }}
        aria-live="polite"
      >
        <Typography color="text.secondary">{t("stamps.feeLine")}</Typography>
        <Typography>{t("money.amount", { amount: formatNumber(fee) })}</Typography>
        <Typography color="text.secondary">{t("stamps.stampsLine")}</Typography>
        <Typography>{t("money.amount", { amount: formatNumber(stampsTotal) })}</Typography>
        <Typography fontWeight={700}>{t("stamps.totalLine")}</Typography>
        <Typography fontWeight={700}>
          {t("money.amount", { amount: formatNumber(fee + stampsTotal) })}
        </Typography>
      </Box>
    </Box>
  );
}
