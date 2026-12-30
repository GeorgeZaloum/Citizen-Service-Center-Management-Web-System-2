import { useEffect, useRef, useState, type ReactNode } from "react";

import { useCenterName, useWords } from "./data";
import { CUE } from "./flight";
import { goTo } from "./scroll";
import { Seal } from "./Seal";
import { Wings } from "./Wings";

function Hand({ on, children, delay = 0 }: { on: boolean; children: ReactNode; delay?: number }) {
  return (
    <span className={on ? "hand on" : "hand"} style={{ transitionDelay: on ? `${delay}ms` : "0ms" }}>
      {children}
    </span>
  );
}

const GLUED = ["fiscal", "local", "local", "red_crescent"];

/** One sheet of paper from the screen to the seal; then the seal opens onto the country. */
export function Journey({ flat }: { flat: boolean }) {
  const { w } = useWords();
  const center = useCenterName();
  const ref = useRef<HTMLElement>(null);
  const wings = useRef<HTMLDivElement>(null);
  const [n, setN] = useState(flat ? 5 : 0);
  const [ink, setInk] = useState(flat);
  const [sealed, setSealed] = useState(flat);
  useEffect(() => {
    if (flat) return undefined;
    const read = () => {
      const r = ref.current!.getBoundingClientRect();
      const p = Math.max(0, Math.min(1, -r.top / (r.height - innerHeight)));
      setN(CUE.steps.filter((x) => p >= x).length - 1);
      setInk(p >= CUE.ink);
      setSealed(p >= CUE.seal);
      // The seal opens like a window onto the country: a circle that grows from where it was pressed.
      const s = ref.current!.querySelector(".seal")!.getBoundingClientRect();
      const t = Math.max(0, Math.min(1, (p - CUE.lift) / (CUE.open - CUE.lift)));
      const el = wings.current!;
      const x = s.left + s.width / 2;
      const y = s.top + s.height / 2 - Math.max(0, r.top) - Math.min(0, r.bottom - innerHeight);
      el.style.visibility = t > 0 ? "visible" : "hidden";
      el.style.clipPath =
        t >= 1
          ? "none"
          : `circle(${(s.width / 2) * Math.min(1, t * 9) + Math.hypot(innerWidth, innerHeight) * t ** 2.2}px at ${x}px ${y}px)`;
      el.style.setProperty("--t", String(t));
    };
    read();
    addEventListener("scroll", read, { passive: true });
    addEventListener("resize", read);
    return () => {
      removeEventListener("scroll", read);
      removeEventListener("resize", read);
    };
  }, [flat]);
  const jump = (i: number) => {
    const r = ref.current!.getBoundingClientRect();
    const cue = i === 5 ? CUE.seal : i === 4 ? CUE.ink : CUE.steps[i];
    goTo(scrollY + r.top + (cue + 0.03) * (r.height - innerHeight));
  };
  const p = w.paper;
  return (
    <section className="journey" id="journey" data-tone="page" ref={ref}>
      <div className="pin">
        <div className="marble">
          <div className="tell">
            <h2>{w.jTitle}</h2>
            <ol>
              {w.steps.map(([title, text], i) => (
                <li
                  key={i}
                  className={i === n ? "now" : i < n ? "past" : ""}
                  aria-current={i === n ? "step" : undefined}
                >
                  <button type="button" onClick={() => jump(i)}>
                    {title}
                  </button>
                  <div>
                    <p>{text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div className="desk" aria-hidden="true">
            <div className={`sheet s${n} ${sealed ? "hit" : ""}`}>
              <div className="sheet-head">
                <p>
                  {w.country}
                  <br />
                  {center.long}
                </p>
                <p>
                  {p.ref}:{" "}
                  <Hand on={n >= 2} delay={900}>
                    <bdi>REQ-2026-000235</bdi>
                  </Hand>
                  <br />
                  {p.date}:{" "}
                  <Hand on={n >= 2} delay={1100}>
                    {p.vDate}
                  </Hand>
                </p>
              </div>
              <h3 className={n >= 1 ? "set" : ""}>
                <span>{p.blank}</span>
                <span>{p.req}</span>
              </h3>
              <dl>
                <div>
                  <dt>{p.name}</dt>
                  <dd>
                    <Hand on={n >= 0} delay={200}>
                      {p.vName}
                    </Hand>
                  </dd>
                </div>
                <div>
                  <dt>{p.mother}</dt>
                  <dd>
                    <Hand on={n >= 2}>{p.vMother}</Hand>
                  </dd>
                </div>
                <div>
                  <dt>{p.place}</dt>
                  <dd>
                    <Hand on={n >= 2} delay={250}>
                      {p.vPlace}
                    </Hand>
                  </dd>
                </div>
                <div>
                  <dt>{p.why}</dt>
                  <dd>
                    <Hand on={n >= 2} delay={550}>
                      {p.vWhy}
                    </Hand>
                  </dd>
                </div>
              </dl>
              <div className="glue">
                <small>{p.glue}</small>
                {GLUED.map((s, i) => (
                  <img
                    key={i}
                    src={`/stamps/${s}.jpg`}
                    alt=""
                    className={`g${i} ${s} ${n >= 3 ? "on" : ""}`}
                    style={{ transitionDelay: n >= 3 ? `${i * 170}ms` : "0ms" }}
                  />
                ))}
              </div>
              <dl className="route">
                <div>
                  <dt>{p.pay}</dt>
                  <dd>
                    <Hand on={n >= 3} delay={750}>
                      {p.paid}
                    </Hand>
                  </dd>
                </div>
                <div>
                  <dt>{p.got}</dt>
                  <dd>
                    <Hand on={n >= 4}>{p.by}</Hand>
                  </dd>
                </div>
              </dl>
              <div className="ink-spot">
                <div className={sealed ? "ink on old" : ink ? "ink on" : "ink"}>{p.processing}</div>
              </div>
              <div className={sealed ? "seal on" : "seal"}>
                <Seal />
                <i data-eagle="seal" />
              </div>
              <small className="sample">{p.sample}</small>
            </div>
          </div>
        </div>
        <Wings flat={flat} box={wings} />
      </div>
    </section>
  );
}
