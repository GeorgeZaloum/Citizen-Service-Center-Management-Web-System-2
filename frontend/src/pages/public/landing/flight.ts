// One eagle for the whole page. It hangs on the wall, flies into the header to become the logo, comes
// down to seal the paper, rises over the governorates and lands on the wall again. Its place is always
// read from real elements on the page (data-eagle="…"), so it can never drift away from the layout.
export type Perch = "hero" | "brand" | "identity" | "seal" | "wings" | "foot";
export interface Pose {
  x: number;
  y: number;
  w: number;
}

export const flight = {
  lit: new Float32Array(20), // how brightly each feather glows: 1 … 14 the governorates, 15 … 19 the regions (tail)
  target: 13,
  group: [] as number[], // the feathers of the chosen region
  beat: 0, // the identity story: 0 the stars, 1 the wings, 2 the tail
  stars: 0,
  told: 0, // seconds since the beat began
  wave: 0,
  dim: { value: 0 },
  speed: 0,
  at: "hero" as Perch,
  travelling: false,
  sealed: false,
  journey: 0, // 0 … 1 along the pinned scene
  day: 1,
  open: 0, // the shutters of the window: 0 closed, 1 the light is in
  playful: () => flight.at === "hero" || flight.at === "wings" || flight.at === "foot",
};

export const CUE = {
  steps: [0, 0.09, 0.18, 0.29, 0.41, 0.53],
  ink: 0.445,
  take: 0.5,
  seal: 0.585,
  lift: 0.64,
  open: 0.8,
};

const els: Partial<Record<Perch, HTMLElement | null>> = {};
export const perch = (name: Perch) =>
  els[name]?.isConnected
    ? els[name]!
    : (els[name] = document.querySelector<HTMLElement>(`[data-eagle=${name}]`));

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const RATIO = 1626 / 2166; // the emblem with its stars

function rect(name: Perch): Pose {
  const r = perch(name)?.getBoundingClientRect();
  if (!r) return { x: 0, y: 0, w: 1 };
  const w = Math.min(r.width, r.height / RATIO);
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, w };
}

/** Where the eagle is for the current scroll position. */
export function pose(): Pose {
  const H = innerHeight,
    y = scrollY;
  const j = document.getElementById("journey")!.getBoundingClientRect();
  const top = y + j.top,
    len = j.height - H,
    end = document.documentElement.scrollHeight - H;
  const id = document.getElementById("identity")!.getBoundingClientRect(),
    idTop = y + id.top,
    idEnd = idTop + id.height - H;
  flight.journey = Math.max(0, Math.min(1, (y - top) / len));
  const at = (p: number) => top + len * p;
  const keys: [number, Perch][] = [
    [0, "hero"],
    [H * 0.12, "hero"],
    [H * 0.8, "brand"],
    [idTop - H * 0.72, "brand"],
    [idTop + H * 0.06, "identity"],
    [idEnd, "identity"],
    [idEnd + H * 0.72, "brand"],
    [at(CUE.take), "brand"],
    [at(CUE.seal), "seal"],
    [at(CUE.lift), "seal"],
    [at(CUE.open), "wings"],
    [top + len + H * 0.1, "wings"],
    [top + len + H * 0.85, "brand"],
    [end - H * 0.7, "brand"],
    [end - 2, "foot"],
  ];
  let i = 0;
  while (i < keys.length - 2 && y >= keys[i + 1][0]) i += 1;
  const [a, from] = keys[i],
    [b, to] = keys[i + 1];
  const t = Math.max(0, Math.min(1, (y - a) / Math.max(1, b - a)));
  flight.travelling = from !== to && t > 0 && t < 1;
  flight.at = t < 0.5 ? from : to;
  if (from === to) return rect(from);
  const e = ease(t),
    A = rect(from),
    B = rect(to);
  // The size changes evenly to the eye when it is multiplied, not added; the path is a shallow arc.
  const lift = Math.sin(Math.PI * e) * H * (to === "seal" ? 0.1 : 0.04);
  return { x: A.x + (B.x - A.x) * e, y: A.y + (B.y - A.y) * e - lift, w: A.w * (B.w / A.w) ** e };
}

/** What happens when a feather of the 3D eagle (or its body: -1) is pressed: the governorates section takes it (Wings.tsx). */
export const feather: { pick: (index: number) => void } = { pick: () => undefined };
