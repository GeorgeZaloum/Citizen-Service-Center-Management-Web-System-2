import { useEffect, useRef, useState } from "react";

import { useWords } from "./data";
import { flight } from "./flight";
import { WingEagle } from "./WingEagle";

/** The meaning of the emblem: the 3D eagle itself comes down from the header, and what each beat names
 *  lights up on it. */
export function Identity({ flat }: { flat: boolean }) {
  const { l } = useWords();
  const root = useRef<HTMLElement>(null);
  const [beat, setBeat] = useState(0);
  const t = l.identity;
  useEffect(() => {
    flight.beat = beat;
  }, [beat]);
  useEffect(() => {
    if (flat) return undefined;
    const read = () => {
      const r = root.current!.getBoundingClientRect();
      setBeat(Math.max(0, Math.min(2, Math.floor((-r.top / (r.height - innerHeight)) * 3))));
    };
    read();
    addEventListener("scroll", read, { passive: true });
    return () => removeEventListener("scroll", read);
  }, [flat]);
  return (
    <section
      className="identity"
      id="identity"
      data-tone="velvet"
      ref={root}
      aria-labelledby="id-title"
      data-beat={beat}
    >
      <div className="id-pin">
        <div className="wide id-grid">
          <div>
            <p className="gold-kick">{t.kicker}</p>
            <h2 id="id-title">{t.title}</h2>
            <div className="beats">
              {t.beats.map((b, i) => (
                <div key={i} className={i === beat ? "beat now" : i < beat ? "beat past" : "beat"}>
                  <span className="medal" aria-hidden="true">
                    <span>{b.digits}</span>
                  </span>
                  <div>
                    <h3>{b.title}</h3>
                    <p>{b.text}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="ticks" aria-hidden="true">
              {t.beats.map((_, i) => (
                <i key={i} className={i === beat ? "on" : ""} />
              ))}
            </div>
          </div>
          <div className="perch" data-eagle="identity">
            {flat && <WingEagle active={-1} />}
          </div>
        </div>
      </div>
    </section>
  );
}
