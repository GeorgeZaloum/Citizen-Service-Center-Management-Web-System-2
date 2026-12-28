import Box from "@mui/material/Box";
import type { ReactNode } from "react";

import { PLAQUE } from "./plaque-style";

// The plaque's parts (see plaque-style.ts for the plaque itself and its hover).

function Corner({ top, start }: { top: boolean; start: boolean }) {
  return (
    <Box
      aria-hidden="true"
      className="plaque-corner"
      sx={{
        position: "absolute",
        width: 18,
        height: 18,
        [top ? "top" : "bottom"]: 10,
        [start ? "insetInlineStart" : "insetInlineEnd"]: 10,
        borderColor: PLAQUE.gold,
        borderStyle: "solid",
        borderWidth: 0,
        [top ? "borderTopWidth" : "borderBottomWidth"]: 1.5,
        [start ? "borderInlineStartWidth" : "borderInlineEndWidth"]: 1.5,
        opacity: 0.7,
        transition: "opacity 300ms",
        pointerEvents: "none",
      }}
    />
  );
}

/** The four gold corner brackets. */
export function PlaqueCorners() {
  return (
    <>
      <Corner top start />
      <Corner top start={false} />
      <Corner top={false} start />
      <Corner top={false} start={false} />
    </>
  );
}

/** A sign drawn in a thin double gold frame. */
export function PlaqueIcon({ children, size = 56 }: { children: ReactNode; size?: number }) {
  return (
    <Box
      aria-hidden="true"
      sx={{
        width: size,
        height: size,
        flexShrink: 0,
        display: "grid",
        placeItems: "center",
        border: `1px solid ${PLAQUE.line}`,
        outline: "1px solid rgba(217,191,133,0.12)",
        outlineOffset: 4,
        borderRadius: "10px",
        color: PLAQUE.gold,
        bgcolor: "rgba(3,17,13,0.35)",
        "& svg": { fontSize: size * 0.5 },
      }}
    >
      {children}
    </Box>
  );
}

/** A gold rule that draws itself across when the plaque is hovered. */
export function PlaqueRule() {
  return (
    <Box
      data-rule
      aria-hidden="true"
      sx={{
        height: "1px",
        // Written for left to right: the RTL style plugin mirrors "right"/"left" for Arabic, so the
        // rule always starts at the reading edge.
        background: `linear-gradient(to right, ${PLAQUE.gold}, transparent)`,
        transform: "scaleX(0.25)",
        transformOrigin: "left",
        transition: "transform 600ms cubic-bezier(0.2,0,0,1)",
      }}
    />
  );
}
