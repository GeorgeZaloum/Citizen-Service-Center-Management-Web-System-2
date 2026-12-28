import { useEffect, useRef, useState, type RefObject } from "react";

import { Way } from "./bits";
import { usePlaces, useWords } from "./data";
import { CUE, feather, flight } from "./flight";
import { goTo, wingsTop } from "./scroll";
import { WingEagle } from "./WingEagle";

/** Fourteen feathers, fourteen governorates, over a photograph of the chosen one. */
export function Wings({ flat, box }: { flat: boolean; box: RefObject<HTMLDivElement> }) {
  const { w, lang } = useWords();
  const { places, regions } = usePlaces();
  const [chosen, setChosen] = useState<number | null>(null);
  const [region, setRegionOnly] = useState<number | null>(null);
  const capital = Math.max(
    0,
    places.findIndex((p) => p.slug === "damascus"),
  );
  const gov = chosen ?? capital;
  const g = places[gov];

  const setRegion = (r: number | null) => {
    setRegionOnly(r);
    if (r !== null && g?.region !== regions[r].slug)
      setChosen(places.map((p) => p.region).lastIndexOf(regions[r].slug));
  };
  const setGov = (i: number) => {
    if (i > 13) return regions[i - 14] ? setRegion(i - 14) : undefined;
    if (!places[i]) return undefined;
    setChosen(i);
    setRegionOnly((r) => (r !== null && places[i].region !== regions[r].slug ? null : r));
    return undefined;
  };
  const latest = useRef(setGov);
  latest.current = setGov;
  useEffect(() => {
    feather.pick = (i) => latest.current(i);
    return () => {
      feather.pick = () => undefined;
    };
  }, []);

  const out = (i: number) => region !== null && places[i].region !== regions[region].slug;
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
    if (!photo) return;
    setShots((old) =>
      old[old.length - 1] === photo ? old : [...old.filter((x) => x !== photo).slice(-1), photo],
    );
  }, [photo]);

  const column = (from: number) => (
    <ul>
      {places.slice(from, from + 7).map((place, k) => {
        const i = from + k;
        return (
          <li key={place.slug}>
            <button
              type="button"
              className={out(i) ? "out" : ""}
              aria-pressed={gov === i}
              onPointerEnter={(e) => e.pointerType === "mouse" && !out(i) && setGov(i)}
              onFocus={() => setGov(i)}
              onClick={() => setGov(i)}
            >
              {place.name}
            </button>
          </li>
        );
      })}
    </ul>
  );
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
          <button type="button" aria-pressed={region === null} onClick={() => setRegion(null)}>
            {w.every}
          </button>
          {regions.map((r, i) => (
            <button type="button" key={r.slug} aria-pressed={region === i} onClick={() => setRegion(i)}>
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
          {flat && <WingEagle active={gov} group={lit} onPick={setGov} />}
        </div>
        <div className="rw" dir={dir}>
          {column(0)}
        </div>
      </div>
      {g && (
        <div className="about" aria-live="polite" key={g.slug}>
          <h3>{g.name}</h3>
          <p>{g.text}</p>
          <Way to={`/governorates/${g.slug}`}>{w.read}</Way>
        </div>
      )}
    </div>
  );
}
