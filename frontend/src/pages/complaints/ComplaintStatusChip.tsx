import Chip, { type ChipProps } from "@mui/material/Chip";
import { useTranslation } from "react-i18next";

import type { ComplaintStatus } from "@/api/contracts";

const COLOR: Record<ComplaintStatus, ChipProps["color"]> = {
  OPEN: "warning",
  IN_REVIEW: "info",
  CLOSED: "success",
};

export function ComplaintStatusChip({
  status,
  size = "small",
}: {
  status: ComplaintStatus;
  size?: ChipProps["size"];
}) {
  const { t } = useTranslation("feedback");
  return <Chip label={t(`status.${status}`)} color={COLOR[status]} size={size} variant="outlined" />;
}
