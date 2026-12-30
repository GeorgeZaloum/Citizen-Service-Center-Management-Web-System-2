import { keyframes } from "@emotion/react";
import Box from "@mui/material/Box";
import { useTheme } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import { useId } from "react";
import { useTranslation } from "react-i18next";

import { useSplashHold } from "@/app/splash";

import { EMBLEM_PATH, EMBLEM_STARS, EMBLEM_VIEWBOX } from "./emblem-path";

// The site's one loading sign. The eagle is drawn as a faint gold outline, and liquid gold rises
// inside it from the feet to the head, like a battery charging, with a bright line on the surface;
// once full it glows, fades and fills again. Above it the three stars of the flag float up and down
// in turn, as one wave. With reduced motion: the full eagle and the stars, still, breathing softly.

const H = EMBLEM_VIEWBOX.height;
const W = EMBLEM_VIEWBOX.width;
const TOP = -260; // room for the stars and their float above the head
const CYCLE = "2.6s";

const rise = keyframes`
  0%   { transform: translateY(${H}px); }
  70%  { transform: translateY(0px); }
  100% { transform: translateY(0px); }
`;
const fill = keyframes`
  0%, 72% { opacity: 1; filter: none; }
  80%     { opacity: 1; filter: brightness(1.25) drop-shadow(0 0 40px rgba(243,227,179,0.55)); }
  100%    { opacity: 0; filter: none; }
`;
const surface = keyframes`
  0%, 66% { opacity: 1; }
  72%, 100% { opacity: 0; }
`;
const float = keyframes`
  0%, 100% { transform: translateY(0px) rotate(0deg); }
  50%      { transform: translateY(-70px) rotate(36deg); }
`;
const breathe = keyframes`
  0%, 100% { opacity: 0.85; }
  50%      { opacity: 1; }
`;

function starPoints(cx: number, cy: number, outer: number): string {
  return Array.from({ length: 10 }, (_, i) => {
    const radius = i % 2 === 0 ? outer : outer * 0.42;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    return `${(cx + Math.cos(angle) * radius).toFixed(1)},${(cy + Math.sin(angle) * radius).toFixed(1)}`;
  }).join(" ");
}

export function EagleLoader({ size = 120, label = true }: { size?: number; label?: boolean }) {
  useSplashHold(); // a page that is still loading stays behind the loading screen
  const { t } = useTranslation();
  const theme = useTheme();
  const id = useId().replace(/:/g, "");
  const light = theme.palette.mode === "light";
  const track = light ? "rgba(154,118,40,0.16)" : "rgba(217,191,133,0.14)";
  const rim = light ? "rgba(154,118,40,0.55)" : "rgba(217,191,133,0.5)";

  return (
    <Box role="status" aria-live="polite" sx={{ display: "grid", justifyItems: "center", gap: 1.5 }}>
      <Box
        component="svg"
        viewBox={`0 ${TOP} ${W} ${H - TOP}`}
        aria-hidden="true"
        sx={{
          width: size,
          height: "auto",
          overflow: "visible",
          "& .loader-rise": { animation: `${rise} ${CYCLE} cubic-bezier(0.45, 0, 0.25, 1) infinite` },
          "& .loader-fill": { animation: `${fill} ${CYCLE} ease-in-out infinite` },
          "& .loader-surface": { animation: `${surface} ${CYCLE} linear infinite` },
          "& .loader-star": {
            transformBox: "fill-box",
            transformOrigin: "center",
            animation: `${float} 1.3s ease-in-out infinite`,
          },
          "@media (prefers-reduced-motion: reduce)": {
            "& .loader-rise, & .loader-fill, & .loader-surface, & .loader-star": { animation: "none" },
            animation: `${breathe} 2.4s ease-in-out infinite`,
          },
        }}
      >
        <defs>
          <linearGradient id={`${id}-gold`} x1="0" y1="0" x2="0.35" y2="1">
            <stop offset="0" stopColor="#F3E3B3" />
            <stop offset="0.5" stopColor="#C9AE73" />
            <stop offset="1" stopColor="#8A6A2B" />
          </linearGradient>
          <clipPath id={`${id}-level`}>
            {/* The level of the gold: a full-height block that rises from below. */}
            <rect className="loader-rise" x={0} y={0} width={W} height={H + 40} />
          </clipPath>
        </defs>

        {/* The empty eagle: a faint body and a fine gold rim. */}
        <path d={EMBLEM_PATH} fill={track} fillRule="evenodd" />
        <path
          d={EMBLEM_PATH}
          fill="none"
          stroke={rim}
          strokeWidth={1.4}
          vectorEffect="non-scaling-stroke"
          fillRule="evenodd"
        />

        {/* The gold that fills it, and the bright line on its surface. */}
        <g className="loader-fill">
          <g clipPath={`url(#${id}-level)`}>
            <path d={EMBLEM_PATH} fill={`url(#${id}-gold)`} fillRule="evenodd" />
          </g>
        </g>
        <g clipPath={`url(#${id}-shape)`} className="loader-surface">
          <rect className="loader-rise" x={0} y={-6} width={W} height={12} fill="#FFF3D1" opacity={0.85} />
        </g>
        <defs>
          <clipPath id={`${id}-shape`}>
            <path d={EMBLEM_PATH} fillRule="evenodd" />
          </clipPath>
        </defs>

        {/* The three stars, floating up and down as one wave. */}
        {EMBLEM_STARS.map((star, index) => (
          <polygon
            key={star.x}
            className="loader-star"
            points={starPoints(star.x, star.y, star.r)}
            fill={`url(#${id}-gold)`}
            style={{ animationDelay: `${index * 0.18}s` }}
          />
        ))}
      </Box>
      {label && (
        <Typography variant="caption" sx={{ color: "text.secondary", letterSpacing: "0.02em" }}>
          {t("states.loading")}
        </Typography>
      )}
    </Box>
  );
}
