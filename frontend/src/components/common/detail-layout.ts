/**
 * The detail pages (a request, a complaint, an archived request): the content on the reading side, a
 * narrower column beside it with the status, the people, the payment and the actions. From 900px the
 * side column stays in view while the content scrolls (its own scroll if it is taller than the screen).
 */
export const DETAIL_COLUMNS = { xs: "1fr", md: "minmax(0, 2fr) minmax(300px, 1fr)" } as const;

export const SIDE_STICKY = {
  position: { md: "sticky" },
  top: { md: 76 },
  maxHeight: { md: "calc(100vh - 92px)" },
  overflowY: { md: "auto" },
  // Room for focus rings and card shadows inside the scrolling column.
  p: { md: "2px" },
  m: { md: "-2px" },
  // The cards keep their full height: without this they shrink to fit the column and cut their content.
  "& > *": { flexShrink: 0 },
} as const;
