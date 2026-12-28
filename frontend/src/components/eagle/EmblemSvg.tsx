import { useId } from "react";

import { EMBLEM_PATH, EMBLEM_STARS, EMBLEM_VIEWBOX } from "./emblem-path";

// The emblem flat: the same traced silhouette and the three stars, in a gold gradient. Used when motion
// is reduced, when WebGL is missing, in the light performance mode, in the logo, and in the identity
// story (where `focus` lights the stars or the eagle and dims the other).

function starPoints(cx: number, cy: number, outer: number): string {
  return Array.from({ length: 10 }, (_, i) => {
    const radius = i % 2 === 0 ? outer : outer * 0.42;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    return `${(cx + Math.cos(angle) * radius).toFixed(1)},${(cy + Math.sin(angle) * radius).toFixed(1)}`;
  }).join(" ");
}

const TOP = -250; // room for the stars above the wings

export function EmblemSvg({
  focus = null,
  width,
  height,
  className,
  lit = false,
  outline,
}: {
  focus?: "stars" | "eagle" | null;
  /** Keep the whole emblem lit: the focused part glows instead of the other one dimming. */
  lit?: boolean;
  /** Drawn as a thin line of this colour instead of filled gold (a watermark). */
  outline?: string;
  width?: number | string;
  height?: number | string;
  className?: string;
}) {
  const id = useId().replace(/:/g, "");
  const dim = (part: "stars" | "eagle") => (!lit && focus && focus !== part ? 0.18 : 1);
  const glow = (part: "stars" | "eagle") =>
    lit && focus === part ? "drop-shadow(0 0 14px rgba(255,228,160,0.75)) brightness(1.15)" : "none";
  return (
    <svg
      viewBox={`0 ${TOP} ${EMBLEM_VIEWBOX.width} ${EMBLEM_VIEWBOX.height - TOP}`}
      width={width}
      height={height}
      className={className}
      aria-hidden="true"
      focusable="false"
      style={{ display: "block", width: width ?? "100%", height: height ?? "auto" }}
    >
      <defs>
        <linearGradient id={`${id}-gold`} x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0" stopColor="#F3E3B3" />
          <stop offset="0.5" stopColor="#C9AE73" />
          <stop offset="1" stopColor="#8A6A2B" />
        </linearGradient>
      </defs>
      <path
        d={EMBLEM_PATH}
        fill={outline ? "none" : `url(#${id}-gold)`}
        stroke={outline}
        strokeWidth={outline ? 3 : undefined}
        vectorEffect={outline ? "non-scaling-stroke" : undefined}
        fillRule="evenodd"
        opacity={dim("eagle")}
        style={{ transition: "opacity 500ms, filter 500ms", filter: glow("eagle") }}
      />
      {EMBLEM_STARS.map((star) => (
        <polygon
          key={star.x}
          points={starPoints(star.x, star.y, star.r)}
          fill={outline ? "none" : focus === "stars" ? "#FFF1C8" : `url(#${id}-gold)`}
          stroke={outline}
          strokeWidth={outline ? 1.5 : undefined}
          vectorEffect={outline ? "non-scaling-stroke" : undefined}
          opacity={dim("stars")}
          style={{ transition: "opacity 500ms, fill 400ms, filter 500ms", filter: glow("stars") }}
        />
      ))}
    </svg>
  );
}
