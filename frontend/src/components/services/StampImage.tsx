import { useId } from "react";

import { formatMoney, formatNumber } from "@/lib/format";

import type { StampEmblem } from "@/api/contracts";
import { serverAsset } from "@/app/native/app-target";

/** The paper of a drawn stamp: its colour mixed with white. */
function paperOf(color: string): string {
  const value = /^#[0-9a-f]{6}$/i.test(color) ? color : "#4A4F4C";
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16));
  const mix = (channel: number) => Math.round(channel * 0.1 + 255 * 0.9);
  return `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`;
}

function Emblem({ kind, color }: { kind: StampEmblem; color: string }) {
  switch (kind) {
    case "scales":
      return (
        <g transform="translate(60 52)" stroke={color} strokeWidth="2.2" fill="none">
          <path d="M0 -18 V14 M-16 -10 H16 M-8 16 H8" />
          <path d="M-16 -10 L-22 4 H-10 Z M16 -10 L10 4 H22 Z" fill={color} />
        </g>
      );
    case "shield":
      return (
        <g transform="translate(60 52)" fill={color}>
          <path d="M0 -18 L16 -12 V0 C16 10 8 16 0 19 C-8 16 -16 10 -16 0 V-12 Z" />
          <path d="M0 -10 L8 -7 V0 C8 5 4 9 0 11 Z" fill="var(--paper)" />
        </g>
      );
    case "book":
      return (
        <g transform="translate(60 52)" fill={color}>
          <path d="M-18 -12 C-10 -15 -4 -14 -1 -10 V14 C-4 10 -10 9 -18 12 Z" />
          <path d="M18 -12 C10 -15 4 -14 1 -10 V14 C4 10 10 9 18 12 Z" />
        </g>
      );
    case "column":
      return (
        <g transform="translate(60 52)" fill={color}>
          <path d="M-18 -12 L0 -20 L18 -12 Z" />
          <rect x="-15" y="-9" width="4" height="20" />
          <rect x="-6" y="-9" width="4" height="20" />
          <rect x="2" y="-9" width="4" height="20" />
          <rect x="11" y="-9" width="4" height="20" />
          <rect x="-18" y="12" width="36" height="4" />
        </g>
      );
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

/** The drawing of each kind before the administrator chose one (older data without colour or emblem). */
const LEGACY: Record<string, { color: string; emblem: StampEmblem }> = {
  FISCAL: { color: "#0B5D3B", emblem: "eagle" },
  LOCAL: { color: "#7A4B1E", emblem: "tower" },
  RED_CRESCENT: { color: "#B3261E", emblem: "crescent" },
  MARTYR: { color: "#1F3864", emblem: "star" },
};

interface StampImageProps {
  code: string;
  name: string;
  price: number;
  width?: number;
  /** The photo of a real stamp, uploaded by the System Administrator; without it the stamp is drawn. */
  imageUrl?: string | null;
  color?: string;
  emblem?: StampEmblem | string;
}

/**
 * A stamp kind: the photo of the real stamp when the System Administrator uploaded one, otherwise a
 * drawing with a perforated edge, the kind's colour and emblem, its name and unit price.
 */
export function StampImage({ code, name, price, width = 96, imageUrl, color, emblem }: StampImageProps) {
  if (imageUrl) {
    return (
      <img
        src={serverAsset(imageUrl) ?? undefined}
        alt={`${name} ${formatMoney(price)}`}
        width={width}
        height={(width * 150) / 120}
        loading="lazy"
        style={{
          display: "block",
          objectFit: "contain",
          filter: "drop-shadow(0 1px 2px rgba(0,0,0,.25))",
        }}
      />
    );
  }
  return <DrawnStamp code={code} name={name} price={price} width={width} color={color} emblem={emblem} />;
}

function DrawnStamp({ code, name, price, width = 96, color, emblem }: Omit<StampImageProps, "imageUrl">) {
  const clip = useId();
  const legacy = LEGACY[code];
  const ink = color || legacy?.color || "#4A4F4C";
  const design = {
    color: ink,
    paper: paperOf(ink),
    emblem: (emblem || legacy?.emblem || "star") as StampEmblem,
  };
  const holes = [];
  for (let x = 6; x <= 114; x += 12) holes.push([x, 0], [x, 150]);
  for (let y = 6; y <= 144; y += 12) holes.push([0, y], [120, y]);
  return (
    <svg
      viewBox="0 0 120 150"
      width={width}
      height={(width * 150) / 120}
      role="img"
      aria-label={`${name} ${formatMoney(price)}`}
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
