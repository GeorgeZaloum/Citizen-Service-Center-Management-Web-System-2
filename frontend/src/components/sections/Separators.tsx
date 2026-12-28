import Box from "@mui/material/Box";
import { useTheme } from "@mui/material/styles";
import { useId, useRef } from "react";

import { gsap, useGsap } from "@/lib/motion";

// The separators between the sections of the public pages. Each has its own idea, so the eye knows
// a new chapter begins: a gold line with a Damascene star, a band of Damascene geometry, a fold of
// velvet. All are decorative (aria-hidden).

/**
 * A pause between two chapters of the landing page: a hairline of gold that fades out at both ends
 * (it never meets the screen's edge), broken in the middle by an eight-pointed Damascene star with a
 * diamond on each side. The scroll draws the line out from the star and turns the star into place.
 * Both sides keep the page's dark green, so no seam ever shows.
 */
export function GoldDivider() {
  const root = useRef<HTMLDivElement>(null);
  const rtl = useTheme().direction === "rtl";
  const id = useId().replace(/:/g, "");
  useGsap(root, ({ reduced }) => {
    if (reduced) return;
    const trigger = { trigger: root.current, start: "top 92%", end: "top 45%", scrub: true } as const;
    gsap.from("[data-divider-line]", { scaleX: 0, ease: "none", scrollTrigger: trigger });
    gsap.from("[data-divider-star]", {
      rotate: -135,
      scale: 0.4,
      autoAlpha: 0,
      ease: "none",
      scrollTrigger: trigger,
    });
    gsap.from("[data-divider-diamond]", {
      scale: 0,
      autoAlpha: 0,
      ease: "none",
      stagger: 0.1,
      scrollTrigger: trigger,
    });
  });
  const line = (side: "start" | "end") => (
    <Box
      data-divider-line
      sx={{
        flex: 1,
        height: "1px",
        // The "start" line sits on the right in Arabic and on the left in English. Each line grows
        // out from the star and fades towards the screen's edge.
        transformOrigin: (side === "start") === rtl ? "left center" : "right center",
        background:
          (side === "start") === rtl
            ? "linear-gradient(90deg, rgba(201,174,115,0.85), rgba(201,174,115,0))"
            : "linear-gradient(90deg, rgba(201,174,115,0), rgba(201,174,115,0.85))",
      }}
    />
  );
  const diamond = (
    <Box
      data-divider-diamond
      sx={{ width: 7, height: 7, flexShrink: 0, transform: "rotate(45deg)", bgcolor: "#C9AE73" }}
    />
  );
  return (
    <Box ref={root} aria-hidden="true" sx={{ bgcolor: "#061A15", py: { xs: 3, md: 5 } }}>
      <Box
        sx={{
          maxWidth: 980,
          mx: "auto",
          px: { xs: 4, md: 6 },
          display: "flex",
          alignItems: "center",
          gap: { xs: 1.5, md: 2.5 },
        }}
      >
        {line("start")}
        {diamond}
        <Box
          data-divider-star
          sx={{
            width: 46,
            height: 46,
            flexShrink: 0,
            filter: "drop-shadow(0 0 12px rgba(232,207,149,0.35))",
          }}
        >
          <svg viewBox="0 0 46 46" width="46" height="46">
            <defs>
              <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#F3E3B3" />
                <stop offset="1" stopColor="#A98A45" />
              </linearGradient>
            </defs>
            <g fill="none" stroke={`url(#${id}-g)`} strokeWidth="1.4">
              <rect x="10" y="10" width="26" height="26" />
              <rect x="10" y="10" width="26" height="26" transform="rotate(45 23 23)" />
              <circle cx="23" cy="23" r="6.5" />
            </g>
            <rect x="20" y="20" width="6" height="6" transform="rotate(45 23 23)" fill="#E8CF95" />
          </svg>
        </Box>
        {diamond}
        {line("end")}
      </Box>
    </Box>
  );
}

/** A band of eight-pointed Damascene stars between a dark section and a light (parchment) one. */
export function DamasceneBand({ top = "#061A15", bottom = "#F4EFE3" }: { top?: string; bottom?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <Box
      aria-hidden="true"
      sx={{ position: "relative", height: 120, background: `linear-gradient(${top} 50%, ${bottom} 50%)` }}
    >
      <svg width="100%" height="120" preserveAspectRatio="none" style={{ position: "absolute", inset: 0 }}>
        <defs>
          <pattern id={id} width="60" height="60" patternUnits="userSpaceOnUse">
            <rect width="60" height="60" fill="#0A2E26" />
            <g fill="none" stroke="#C9AE73" strokeWidth="1.1" opacity="0.85">
              <rect x="16" y="16" width="28" height="28" />
              <rect x="16" y="16" width="28" height="28" transform="rotate(45 30 30)" />
              <circle cx="30" cy="30" r="5" />
              <path d="M0 30 H8 M52 30 H60 M30 0 V8 M30 52 V60" />
            </g>
          </pattern>
        </defs>
        <rect x="0" y="30" width="100%" height="60" fill={`url(#${id})`} />
        <line x1="0" y1="30" x2="100%" y2="30" stroke="#C9AE73" strokeWidth="2" />
        <line x1="0" y1="90" x2="100%" y2="90" stroke="#C9AE73" strokeWidth="2" />
      </svg>
    </Box>
  );
}

/** A soft fold of velvet: the end of a light section rolling back into the dark green. */
export function VelvetFold({ top = "#F4EFE3", bottom = "#061A15" }: { top?: string; bottom?: string }) {
  return (
    <Box aria-hidden="true" sx={{ bgcolor: top, lineHeight: 0 }}>
      <svg width="100%" height="120" viewBox="0 0 1440 120" preserveAspectRatio="none">
        <path d="M0 40 C 240 120, 480 0, 720 60 S 1200 110, 1440 30 L1440 120 L0 120 Z" fill={bottom} />
        <path
          d="M0 40 C 240 120, 480 0, 720 60 S 1200 110, 1440 30"
          fill="none"
          stroke="#C9AE73"
          strokeWidth="1.5"
          opacity="0.7"
        />
      </svg>
    </Box>
  );
}
