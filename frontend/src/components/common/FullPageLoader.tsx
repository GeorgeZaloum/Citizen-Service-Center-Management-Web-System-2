import Box from "@mui/material/Box";

import { EagleLoader } from "@/components/eagle/EagleLoader";

/** While the session is checked: the eagle filling with gold, alone in the middle of the page. */
export function FullPageLoader() {
  return (
    <Box sx={{ minHeight: "100vh", display: "grid", placeItems: "center", bgcolor: "background.default" }}>
      <EagleLoader size={140} />
    </Box>
  );
}
