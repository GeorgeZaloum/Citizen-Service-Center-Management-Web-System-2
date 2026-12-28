import ArrowBackRounded from "@mui/icons-material/ArrowBackOutlined";
import ArrowForwardRounded from "@mui/icons-material/ArrowForwardOutlined";
import type { SvgIconProps } from "@mui/material/SvgIcon";
import { useTheme } from "@mui/material/styles";

/** "Go on" in the reading direction: points left in Arabic (RTL), right in English (LTR). */
export function ForwardArrow(props: SvgIconProps) {
  const rtl = useTheme().direction === "rtl";
  return rtl ? <ArrowBackRounded {...props} /> : <ArrowForwardRounded {...props} />;
}

/** "Go back" against the reading direction: points right in Arabic (RTL), left in English (LTR). */
export function BackArrow(props: SvgIconProps) {
  const rtl = useTheme().direction === "rtl";
  return rtl ? <ArrowForwardRounded {...props} /> : <ArrowBackRounded {...props} />;
}
