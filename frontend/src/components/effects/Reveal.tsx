import Box, { type BoxProps } from "@mui/material/Box";
import { useRef } from "react";

import { useRevealOnScroll } from "@/hooks/use-pointer-effects";

/** Rises and fades in when it first scrolls into view; `delay` staggers siblings (ms). */
export function Reveal({ delay = 0, sx, ...props }: BoxProps & { delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useRevealOnScroll(ref);
  return (
    <Box
      ref={ref}
      {...props}
      sx={[
        {
          opacity: 0,
          transform: "translateY(32px) rotateX(8deg)",
          transformOrigin: "50% 100%",
          transition: `opacity 800ms ${delay}ms cubic-bezier(0.2, 0, 0, 1), transform 900ms ${delay}ms cubic-bezier(0.2, 0, 0, 1)`,
          "&[data-visible='true']": { opacity: 1, transform: "none" },
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    />
  );
}
