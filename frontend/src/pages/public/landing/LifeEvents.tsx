import { useEffect, useRef, useState } from "react";

import { tx } from "@/lib/data-text";

import { Go, Way } from "./bits";
import { useServices, useWords } from "./data";

// Each moment finds its services by the words of their (Arabic) names, so a service the center adds
// later appears here by itself.
const EVENTS: { photo: string; match: RegExp }[] = [
  { photo: "baby", match: /ولاد|عائلي/ },
  { photo: "married", match: /زواج|عائلي/ },
  { photo: "home", match: /إيجار|إقامة|سكن/ },
  { photo: "shop", match: /محل|تجاري|ترخيص/ },
  { photo: "car", match: /مركب|سيار|قيادة|سواقة|سوق/ },
  { photo: "record", match: /قيد|مدني|فردي/ },
];

/** Six moments of a life, read as one list; the picture beside it is always the one being read. */
export function LifeEvents() {
  const { l } = useWords();
  const { services } = useServices();
  const root = useRef<HTMLElement>(null);
  const [on, setOn] = useState(0);
  const scrolled = useRef(0);
  const photo = useRef<HTMLDivElement>(null);
  const t = l.life;
  useEffect(() => {
    const read = (event?: Event) => {
      if (event) scrolled.current = event.timeStamp;
      const rows = [...root.current!.querySelectorAll<HTMLElement>(".moment")];
      // The reading line: the middle of the screen, or on a phone the upper part of what the photo leaves free.
      const under = innerWidth < 900 ? photo.current!.getBoundingClientRect().bottom : 0;
      const eye = under + (innerHeight - under) * (under ? 0.4 : 0.5);
      const near = rows.map((r) => {
        const b = r.getBoundingClientRect();
        return Math.abs(b.top + b.height / 2 - eye);
      });
      setOn(near.indexOf(Math.min(...near)));
    };
    read();
    addEventListener("scroll", read, { passive: true });
    return () => removeEventListener("scroll", read);
  }, []);
  return (
    <section className="life-events paper" data-tone="page" ref={root} aria-labelledby="life-title">
      <div className="life-photo" aria-hidden="true" ref={photo}>
        <div>
          {EVENTS.map((e, i) => (
            <img
              key={e.photo}
              src={`/landing/life/${e.photo}.jpg`}
              alt=""
              className={i <= on ? "on" : ""}
              loading="lazy"
              decoding="async"
            />
          ))}
        </div>
      </div>
      <div className="life-text">
        <div className="life-head">
          <h2 id="life-title">{t.title}</h2>
          <p className="soft">{t.lead}</p>
        </div>
        <ol>
          {t.events.map((event, i) => {
            const list = services.filter((s) => EVENTS[i].match.test(s.name)).slice(0, 3);
            return (
              <li
                key={i}
                className={i === on ? "moment on" : "moment"}
                onPointerMove={(e) => {
                  // Only a hand that moves the mouse chooses; a list that scrolls under a resting mouse does not.
                  if (e.pointerType === "touch" || e.timeStamp - scrolled.current < 200) return;
                  setOn(i);
                }}
                onFocus={() => setOn(i)}
              >
                <h3>{event.title}</h3>
                <p>{event.text}</p>
                <div>
                  {list.map((s) => (
                    <Way key={s.id} to={`/services/${s.id}`}>
                      {tx(s)}
                    </Way>
                  ))}
                  <Way
                    className="more"
                    to={list.length ? `/services?search=${encodeURIComponent(event.search)}` : "/services"}
                  >
                    {list.length ? t.related : t.searchCatalog}
                    <Go />
                  </Way>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
