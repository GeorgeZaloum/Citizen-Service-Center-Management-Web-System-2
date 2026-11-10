import { useId } from "react";

import { formatNumber } from "@/lib/format";

/** Colors and emblem of each stamp kind; an unknown kind gets the neutral design. */
const DESIGNS: Record<
  string,
  { color: string; paper: string; emblem: "eagle" | "crescent" | "star" | "tower" }
> = {
  FISCAL: { color: "#0B5D3B", paper: "#E7F2EA", emblem: "eagle" },
  LOCAL: { color: "#7A4B1E", paper: "#F6EDE1", emblem: "tower" },
  RED_CRESCENT: { color: "#B3261E", paper: "#FBE9E7", emblem: "crescent" },
  MARTYR: { color: "#1F3864", paper: "#E8EDF7", emblem: "star" },
};
const NEUTRAL = { color: "#4A4F4C", paper: "#F1F1EF", emblem: "star" as const };

function Emblem({ kind, color }: { kind: (typeof DESIGNS)[string]["emblem"]; color: string }) {
  switch (kind) {
    case "crescent":
      return (
        <g transform="translate(60 52)">
          <circle r="17" fill={color} />
          <circle r="14" cx="6" cy="-2" fill="var(--paper)" />
        </g>
      );
    case "tower":
      return (
        <g transform="translate(60 52)" fill={color}>
          <rect x="-14" y="-4" width="28" height="20" />
          <rect x="-6" y="-18" width="12" height="14" />
          <rect x="-16" y="-10" width="6" height="6" />
          <rect x="10" y="-10" width="6" height="6" />
          <rect x="-3" y="6" width="6" height="10" fill="var(--paper)" />
        </g>
      );
    case "eagle":
      return (
        <g transform="translate(60 52)" fill={color}>
          <path d="M0 -18 L6 -6 L22 -10 L10 2 L14 16 L0 8 L-14 16 L-10 2 L-22 -10 L-6 -6 Z" />
        </g>
      );
    default:
      return (
        <g transform="translate(60 52)" fill={color}>
          <path d="M0 -18 L5 -6 L18 -6 L8 2 L12 16 L0 8 L-12 16 L-8 2 L-18 -6 L-5 -6 Z" />
        </g>
      );
  }
}

/**
 * A drawing of a fiscal stamp: perforated edge, the kind's color and emblem, its name and unit
 * price in new Syrian pounds. It illustrates the kind; it is not an image of a real stamp.
 */
export function StampImage({
  code,
  name,
  price,
  width = 96,
}: {
  code: string;
  name: string;
  price: number;
  width?: number;
}) {
  const clip = useId();
  const design = DESIGNS[code] ?? NEUTRAL;
  const holes = [];
  for (let x = 6; x <= 114; x += 12) holes.push([x, 0], [x, 150]);
  for (let y = 6; y <= 144; y += 12) holes.push([0, y], [120, y]);
  return (
    <svg
      viewBox="0 0 120 150"
      width={width}
      height={(width * 150) / 120}
      role="img"
      aria-label={`${name} ${formatNumber(price)} ل.س`}
      style={{ ["--paper" as string]: design.paper, display: "block" }}
    >
      <defs>
        <clipPath id={clip}>
          <rect width="120" height="150" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect width="120" height="150" fill={design.paper} />
        {holes.map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="4" fill="var(--stamp-bg, #fff)" />
        ))}
      </g>
      <rect x="10" y="10" width="100" height="130" fill="none" stroke={design.color} strokeWidth="2.5" />
      <rect x="14" y="14" width="92" height="122" fill="none" stroke={design.color} strokeWidth="0.8" />
      <text x="60" y="27" textAnchor="middle" fontSize="8.5" fill={design.color} fontWeight="700">
        الجمهورية العربية السورية
      </text>
      <Emblem kind={design.emblem} color={design.color} />
      <text
        x="60"
        y="95"
        textAnchor="middle"
        fontSize="10"
        fill={design.color}
        fontWeight="700"
        direction="rtl"
      >
        {name}
      </text>
      <text
        x="60"
        y="124"
        textAnchor="middle"
        fontSize="17"
        fill={design.color}
        fontWeight="800"
        direction="rtl"
      >
        {`${formatNumber(price)} ل.س`}
      </text>
    </svg>
  );
}
