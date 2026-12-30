import { useEffect, useRef, useState, type RefObject } from "react";

import { Way } from "./bits";
import { fill, usePlaces, useWords } from "./data";
import { CUE, feather, flight } from "./flight";
import { goTo, wingsTop } from "./scroll";
import { WingEagle } from "./WingEagle";

const TURN = 7000; // how long the eagle stays on each feather
const TICK = 250;
// From the wing tip on the reading side, across the body, to the other tip.
const ORDER = {
  ar: [0, 1, 2, 3, 4, 5, 6, 13, 12, 11, 10, 9, 8, 7],
  en: [7, 8, 9, 10, 11, 12, 13, 6, 5, 4, 3, 2, 1, 0],
};
type Pick = { kind: "place" | "region"; index: number };

/**
 * Fourteen feathers, fourteen governorates, over a photograph of the one being shown. Left alone, the
 * eagle goes through them one by one; a press on a feather or a name stays on it, and a press on the
 * eagle's body lets go and starts again. Pointing alone changes nothing.
 */
export function Wings({ flat, box }: { flat: boolean; box: RefObject<HTMLDivElement> }) {
  const { w, lang } = useWords();
  const { places, regions } = usePlaces();
  const [pick, setPick] = useState<Pick | null>(null);
  const [step, setStep] = useState(0);
  const region = pick?.kind === "region" ? pick.index : null;
  const gov = pick?.kind === "place" ? pick.index : region === null ? ORDER[lang][step] : -1;
  const out = (i: number) => region !== null && places[i].region !== regions[region].slug;
  // A region is shown over the photograph of its first governorate.
  const g = places[region === null ? gov : places.findIndex((_, i) => !out(i))];

  const press = (i: number) => {
    if (i < 0) {
      setPick(null);
      setStep(0);
    } else if (i > 13) {
      if (regions[i - 14]) setPick({ kind: "region", index: i - 14 });
    } else if (places[i]) setPick({ kind: "place", index: i });
  };
  const latest = useRef(press);
  latest.current = press;
  useEffect(() => {
    feather.pick = (i) => latest.current(i);
    return () => {
      feather.pick = () => undefined;
    };
  }, []);

  // The round: only the time the section is really on screen counts.
  const held = pick !== null;
  useEffect(() => {
    if (held || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    let seen = 0;
    const id = setInterval(() => {
      const r = box.current?.getBoundingClientRect();
      const middle = innerHeight / 2;
      const here =
        !document.hidden &&
        !!r &&
        r.top < middle &&
        r.bottom > middle &&
        (flat || flight.journey >= CUE.open);
      seen = here ? seen + TICK : 0;
      if (seen < TURN) return;
      seen = 0;
      setStep((n) => (n + 1) % 14);
    }, TICK);
    return () => clearInterval(id);
  }, [held, flat, box]);

  const lit = region === null ? [] : [...places.flatMap((_, i) => (out(i) ? [] : [i])), 14 + region];
  const litKey = lit.join();
  useEffect(() => {
    flight.target = gov;
    flight.group = litKey ? litKey.split(",").map(Number) : [];
  }, [gov, litKey]);

  // The photograph being left stays under the one arriving.
  const [shots, setShots] = useState<string[]>([]);
  const photo = g?.photo ?? "";
  useEffect(() => {
    if (!photo) return undefined;
    let left = false;
    const show = () => {
      if (left) return;
      setShots((old) =>
        old[old.length - 1] === photo ? old : [...old.filter((x) => x !== photo).slice(-3), photo],
      );
    };
    const image = new Image();
    image.onload = () => void image.decode().then(show, show); // it arrives whole, never half loaded
    image.onerror = show;
    image.src = photo;
    return () => {
      left = true;
    };
  }, [photo]);

  const column = (from: number) => (
    <ul>
      {places.slice(from, from + 7).map((place, k) => {
        const i = from + k;
        return (
          <li key={place.slug}>
            <button
              type="button"
              className={out(i) ? "out" : gov === i ? "lit" : ""}
              aria-pressed={held && gov === i}
              onClick={() => press(i)}
            >
              {place.name}
            </button>
          </li>
        );
      })}
    </ul>
  );
  const tales = [
    ...places.map((place, i) => ({ ...place, kind: "place", on: gov === i })),
    ...regions.map((r, i) => ({
      ...r,
      kind: "region",
      on: region === i,
      name: fill(w.regionTitle, { name: r.name }),
      text:
        r.text ||
        fill(w.regionHas, {
          list: places
            .filter((p) => p.region === r.slug)
            .map((p) => p.name)
            .join(lang === "ar" ? "، " : ", "),
        }),
    })),
  ];
  const dir = lang === "ar" ? "rtl" : "ltr";
  return (
    <div
      className="wings"
      id="wings"
      ref={box}
      onFocusCapture={() => {
        if (!flat && flight.journey < CUE.open) goTo(wingsTop());
      }}
    >
      <div className="views" aria-hidden="true">
        {shots.map((src) => (
          <img key={src} src={src} alt="" />
        ))}
      </div>
      <header>
        <h2>{w.wTitle}</h2>
        <p>{w.wLead}</p>
        <div className="regions" role="group" aria-label={w.every}>
          <button type="button" aria-pressed={region === null} onClick={() => press(-1)}>
            {w.every}
          </button>
          {regions.map((r, i) => (
            <button type="button" key={r.slug} aria-pressed={region === i} onClick={() => press(14 + i)}>
              {r.name}
            </button>
          ))}
        </div>
      </header>
      <div className="spread" dir="ltr">
        <div className="lw" dir={dir}>
          {column(7)}
        </div>
        <div className="perch" data-eagle="wings">
          {flat && <WingEagle active={gov} group={lit} onPick={press} />}
        </div>
        <div className="rw" dir={dir}>
          {column(0)}
        </div>
      </div>
      {g && (
        <div className="about" aria-live={held ? "polite" : "off"}>
          {/* Every name and text lies in the same place and only the chosen one shows: the block always has
              the size of the longest, so the eagle above it never moves. */}
          <h3>
            {tales.map((tale) => (
              <span key={tale.slug} className={`${tale.kind} ${tale.on ? "on" : ""}`}>
                {tale.name}
              </span>
            ))}
          </h3>
          <div className="tales">
            {tales.map((tale) => (
              <p key={tale.slug} className={tale.on ? "on" : ""}>
                {tale.text}
              </p>
            ))}
          </div>
          <Way className={region === null ? "" : "none"} to={`/governorates/${g.slug}`}>
            {w.read}
          </Way>
        </div>
      )}
    </div>
  );
}
