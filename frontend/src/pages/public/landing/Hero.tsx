import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";

import type { CatalogService } from "@/api/contracts";
import { tx } from "@/lib/data-text";
import { gsap } from "@/lib/motion";

import { Go, Way } from "./bits";
import { fill, useServices, useWords } from "./data";
import { goToSection } from "./scroll";
import { WingEagle } from "./WingEagle";

/** Counts up from zero once the page has opened. */
function Count({ to, flat, wait }: { to: number; flat: boolean; wait: number }) {
  const { num } = useWords();
  const [n, setN] = useState(flat ? to : 0);
  useEffect(() => {
    if (flat) {
      setN(to);
      return undefined;
    }
    const v = { n: 0 };
    const tween = gsap.to(v, {
      n: to,
      duration: 1.1,
      delay: wait,
      ease: "power3.out",
      onUpdate: () => setN(Math.round(v.n)),
    });
    return () => {
      tween.kill();
    };
  }, [to, flat, wait]);
  return <>{num(n)}</>;
}

const DUST = Array.from({ length: 26 }, (_, i) => ({
  left: `${(i * 37 + 11) % 100}%`,
  top: `${(i * 53 + 7) % 100}%`,
  width: 4 + ((i * 7) % 4) * 2,
  height: 4 + ((i * 7) % 4) * 2,
  animationDelay: `${(i % 9) * 0.6}s`,
}));

const plain = (x: string) => x.replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").toLowerCase();

/** Services to finish the sentence by example: short enough for the line, one department after another. */
function examplesOf(services: CatalogService[], limit: number): CatalogService[] {
  const byDepartment = new Map<number, CatalogService[]>();
  for (const s of services) {
    if (s.available && tx(s).length <= limit)
      byDepartment.set(s.department_id, [...(byDepartment.get(s.department_id) ?? []), s]);
  }
  const rows = [...byDepartment.values()];
  const longest = Math.max(0, ...rows.map((r) => r.length));
  return Array.from({ length: longest }, (_, i) => rows.flatMap((r) => r[i] ?? [])).flat();
}

/** What the visitor needs, as one sentence they finish themselves; until then it is finished by example. */
function Ask({ flat }: { flat: boolean }) {
  const { lang, l, w, days, cost } = useWords();
  const { services } = useServices();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const [held, setHeld] = useState(false);
  const word = plain(q.trim());
  const hits =
    word.length > 1
      ? services
          .filter((s) => plain(`${s.name} ${s.description} ${s.name_en ?? ""}`).includes(word))
          .slice(0, 3)
      : [];
  // The language is part of the key: the names, and so what fits, change with it.
  const examples = useMemo(() => examplesOf(services, lang === "ar" ? 22 : 28), [services, lang]);
  const shown = examples.length ? examples[i % examples.length] : undefined;

  useEffect(() => {
    if (flat || held || q || examples.length < 2) return undefined;
    const id = setTimeout(() => setI((n) => n + 1), i ? 4600 : 7200);
    return () => clearTimeout(id);
  }, [flat, held, q, i, examples.length]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const term = q.trim();
    navigate(
      term ? `/services?search=${encodeURIComponent(term)}` : shown ? `/services/${shown.id}` : "/services",
      { viewTransition: true },
    );
  };
  const written = (s: CatalogService) =>
    fill(w.article, {
      article: /^[AEIOU]/.test(tx(s)) ? "an" : "a",
      name: lang === "en" ? tx(s).toLowerCase() : tx(s),
    });

  return (
    <div
      className="ask-all"
      data-typing={q ? "" : undefined}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
    >
      <form className="ask" role="search" onSubmit={submit}>
        <label htmlFor="ask">{w.ask1}</label>
        <div className="ask-line">
          <input
            id="ask"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onFocus={() => setHeld(true)}
            onBlur={() => setHeld(false)}
            aria-label={l.servicesIntro.searchLabel}
            autoComplete="off"
            spellCheck={false}
          />
          {!q && shown && (
            <span className="ask-ink" key={`${lang}${i}`} aria-hidden="true">
              {written(shown)}
            </span>
          )}
          <i className="dots" aria-hidden="true" />
        </div>
        <button type="submit" className="ask-go">
          {q.trim() || !shown ? l.servicesIntro.search : w.askOpen}
          <Go />
        </button>
      </form>
      <div className="ask-out">
        {!q ? (
          shown && (
            <p key={`${lang}${i}`}>
              {fill(w.askFacts, {
                department: tx(shown, "department_name"),
                days: days(shown.completion_days),
                cost: cost(shown),
              })}
            </p>
          )
        ) : hits.length > 0 ? (
          <ul>
            {hits.map((s) => (
              <li key={s.id}>
                <Way to={`/services/${s.id}`}>
                  <b>{tx(s)}</b>
                  <span>{tx(s, "department_name")}</span>
                </Way>
              </li>
            ))}
          </ul>
        ) : (
          <p>{w.askNone}</p>
        )}
      </div>
    </div>
  );
}

export function Hero({ flat }: { flat: boolean }) {
  const { l, w } = useWords();
  const { services, departments } = useServices();
  const facts = [
    services.length,
    departments.length,
    Math.round(services.reduce((sum, s) => sum + s.completion_days, 0) / (services.length || 1)),
  ];
  return (
    <section className="hero" data-tone="hero" aria-labelledby="hero-title">
      <div className="perch" data-eagle="hero">
        {flat && <WingEagle active={-1} />}
      </div>
      <div className="dust" aria-hidden="true">
        {DUST.map((style, i) => (
          <span key={i} style={style} />
        ))}
      </div>
      <div className="hero-copy">
        <h1 id="hero-title">
          <i className="base" />
          {l.hero.title}
        </h1>
        <p className="hero-lead">{l.hero.lead}</p>
        <Ask flat={flat} />
      </div>
      <div className="hero-rail">
        <p>
          {services.length > 0 &&
            facts.map((n, i) => (
              <span key={i}>
                <b>
                  <Count to={n} flat={flat} wait={2.3 + i * 0.18} />
                </b>{" "}
                {w.railFacts[i]}{" "}
              </span>
            ))}
        </p>
        <a
          href="#today"
          onClick={(event) => {
            event.preventDefault();
            goToSection("today", flat);
          }}
        >
          {l.hero.track}
          <Go />
        </a>
      </div>
    </section>
  );
}
