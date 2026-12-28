import { EMBLEM_PATH, EMBLEM_STARS } from "@/components/eagle/emblem-path";

const star = (cx: number, cy: number, r: number) =>
  Array.from({ length: 10 }, (_, i) => {
    const q = i % 2 ? r * 0.42 : r,
      a = -Math.PI / 2 + (i * Math.PI) / 5;
    return `${cx + Math.cos(a) * q},${cy + Math.sin(a) * q}`;
  }).join(" ");
// A notary's foil seal: a scalloped gold disc with the eagle pressed into it.
const edge = Array.from({ length: 144 }, (_, i) => {
  const a = (i * Math.PI) / 72,
    r = 96 + Math.cos(a * 36) * 3.2;
  return `${(100 + Math.cos(a) * r).toFixed(1)},${(100 + Math.sin(a) * r).toFixed(1)}`;
}).join(" ");

export function Seal() {
  return (
    <svg viewBox="0 0 200 200" aria-hidden="true">
      <defs>
        <linearGradient id="foil" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f6e7b9" />
          <stop offset=".32" stopColor="#c9a557" />
          <stop offset=".5" stopColor="#f1dda3" />
          <stop offset=".72" stopColor="#b48a3a" />
          <stop offset="1" stopColor="#e3c985" />
        </linearGradient>
        <linearGradient id="foil2" x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#efdba0" />
          <stop offset=".55" stopColor="#bd9646" />
          <stop offset="1" stopColor="#e9d193" />
        </linearGradient>
      </defs>
      <polygon points={edge} fill="url(#foil)" />
      <circle
        cx="100"
        cy="100"
        r="82"
        fill="url(#foil2)"
        stroke="#8d6a26"
        strokeOpacity=".55"
        strokeWidth="1.2"
      />
      <circle cx="100" cy="100" r="77" fill="none" stroke="#8d6a26" strokeOpacity=".45" strokeWidth=".8" />
      {[
        ["#fff6d8", 1.1],
        ["#6f5118", 0],
      ].map(([fill, d]) => (
        <g
          key={String(fill)}
          fill={String(fill)}
          transform={`translate(${37 + Number(d)} ${69 + Number(d)}) scale(.0582)`}
        >
          <path d={EMBLEM_PATH} fillRule="evenodd" />
          {EMBLEM_STARS.map((s) => (
            <polygon key={s.x} points={star(s.x, s.y, s.r)} />
          ))}
        </g>
      ))}
    </svg>
  );
}
