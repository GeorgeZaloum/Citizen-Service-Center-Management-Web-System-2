import Box from "@mui/material/Box";
import { useSearchParams } from "react-router-dom";

import { useColorArea } from "@/app/theme/ColorModeProvider";
import type { EdgeStyle } from "@/components/eagle/EmblemModel";
import { EagleStage } from "@/components/eagle/EagleStage";

/** Development only: the emblem alone, full screen, to tune its look (?edge=soft|medal|sharp). */
export default function EagleLabPage() {
  useColorArea("public");
  const [params] = useSearchParams();
  const edge = (params.get("edge") as EdgeStyle | null) ?? "medal";
  return (
    <Box sx={{ height: "100vh", bgcolor: "#03110D" }}>
      <EagleStage edge={edge} zoom={Number(params.get("zoom") ?? 1)} />
    </Box>
  );
}
