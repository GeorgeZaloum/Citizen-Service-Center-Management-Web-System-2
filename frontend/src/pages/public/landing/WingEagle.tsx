import { EMBLEM_PATH, EMBLEM_STARS } from "@/components/eagle/emblem-path";
import { FEATHERS } from "./feathers";

// The flat eagle, for people who ask for less motion (or have no WebGL): the same feathers, cut on the
// emblem's own outline, each lit by a gradient that starts at nothing where it leaves the body.
const star = (cx: number, cy: number, r: number) =>
  Array.from({ length: 10 }, (_, i) => {
    const q = i % 2 ? r * 0.42 : r,
      a = -Math.PI / 2 + (i * Math.PI) / 5;
    return `${cx + Math.cos(a) * q},${cy + Math.sin(a) * q}`;
  }).join(" ");

export function WingEagle({
  active,
  group = [],
  onPick,
}: {
  active: number;
  group?: number[];
  onPick?: (i: number) => void;
}) {
  return (
    <svg viewBox="-10 -250 2186 1640" className="wing-eagle" aria-hidden="true">
      <defs>
        <linearGradient id="wg" x1="0" y1="0" x2=".3" y2="1">
          <stop offset="0" stopColor="#c9a65c" />
          <stop offset=".55" stopColor="#a27c35" />
          <stop offset="1" stopColor="#6f501c" />
        </linearGradient>
        {FEATHERS.map((f, i) => (
          <linearGradient
            key={i}
            id={`f${i}`}
            gradientUnits="userSpaceOnUse"
            x1={f.root[0]}
            y1={f.root[1]}
            x2={f.tip[0]}
            y2={f.tip[1]}
          >
            <stop offset=".04" stopColor="#f0bb52" stopOpacity="0" />
            <stop offset=".5" stopColor="#f3c765" stopOpacity=".8" />
            <stop offset="1" stopColor="#ffe39a" />
          </linearGradient>
        ))}
      </defs>
      <path d={EMBLEM_PATH} fill="url(#wg)" fillRule="evenodd" onClick={() => onPick?.(-1)} />
      {EMBLEM_STARS.map((s) => (
        <polygon key={s.x} points={star(s.x, s.y, s.r)} fill="url(#wg)" />
      ))}
      {FEATHERS.map((f, i) => (
        <path
          key={i}
          d={f.d}
          fill={`url(#f${i})`}
          className={i === active || group.includes(i) ? "feather on" : "feather"}
          onClick={() => onPick?.(i)}
        />
      ))}
    </svg>
  );
}
