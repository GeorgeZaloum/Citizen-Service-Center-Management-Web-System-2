import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";

import type { CalendarDay } from "@/api/contracts";
import { tx } from "@/lib/data-text";

import { fill, useToday, useWords, works } from "./data";

const REFERENCE = /^REQ-\d{4}-\d{6,}$/;

/** The working day as the sun's path: the open hours are drawn thick, the sun stands at this minute. */
function DayArc({ start, end, at, open }: { start: string; end: string; at: number; open: boolean }) {
  const { hour } = useWords();
  const hours = (time: string) => Number(time.slice(0, 2)) + Number(time.slice(3, 5)) / 60;
  const place = (h: number) => {
    const a = Math.PI * (1 - (Math.max(5, Math.min(19, h)) - 5) / 14);
    return [300 + Math.cos(a) * 270, 170 - Math.sin(a) * 140];
  };
  const path = (a: number, b: number) =>
    Array.from({ length: 41 }, (_, i) =>
      place(a + ((b - a) * i) / 40)
        .map((v) => v.toFixed(1))
        .join(" "),
    ).join("L");
  const now = at / 60;
  const [x, y] = place(now);
  const [ax, ay] = place(hours(start));
  const [bx, by] = place(hours(end));
  return (
    <svg className={open ? "arc open" : "arc"} viewBox="0 0 600 196" direction="ltr" aria-hidden="true">
      <path d={`M${path(5, 19)}`} className="sky" />
      <path d={`M${path(hours(start), hours(end))}`} className="run" pathLength={1} />
      <path d="M0 170H600" className="ground" />
      {now > 5 && now < 19 && (
        <g transform={`translate(${x} ${y})`}>
          <circle r="26" className="halo" />
          <circle r="13" className="sun" />
        </g>
      )}
      <text x={ax - 14} y={ay - 8} textAnchor="end">{`\u2068${hour(start)}\u2069`}</text>
      <text x={bx + 14} y={by - 8}>{`\u2068${hour(end)}\u2069`}</text>
    </svg>
  );
}

export function Today() {
  const { l, w, lang, hour } = useWords();
  const [now] = useState(() => new Date());
  const { days, start, end, open, next, known, at } = useToday(now);
  const navigate = useNavigate();
  const [reference, setReference] = useState("");
  const [bad, setBad] = useState(false);
  const locale = lang === "ar" ? "ar-SY-u-nu-latn" : "en-GB";
  const date = (day: CalendarDay) => new Date(`${day.date}T12:00:00`);
  const label = (day: CalendarDay) =>
    day.kind === "HOLIDAY"
      ? tx(day.entries[0]) || l.track.holiday
      : day.kind === "WEEKEND"
        ? l.track.weekend
        : day.kind === "EXTRA_WORKDAY"
          ? l.track.extraWorkday
          : l.track.workday;
  const holiday = days.find((day) => day.kind === "HOLIDAY");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = reference.trim().toUpperCase();
    if (!REFERENCE.test(value)) return setBad(true);
    return navigate(`/citizen/track?reference=${encodeURIComponent(value)}`, { viewTransition: true });
  };

  return (
    <section className="today" id="today">
      <div className="state">
        {known && (
          <>
            <h2>{open ? w.open : w.closed}</h2>
            <p>
              {open
                ? fill(w.openTill, { hour: hour(end) })
                : next &&
                  fill(next === days[0] ? w.opensToday : w.opensOn, {
                    day: date(next).toLocaleDateString(locale, { weekday: "long" }),
                    hour: hour(start),
                  })}{" "}
              {w.online}
            </p>
          </>
        )}
        <DayArc start={start} end={end} at={at} open={open} />
        <ol aria-label={w.next}>
          {days.map((day) => (
            <li
              key={day.date}
              className={day.kind === "HOLIDAY" ? "hol" : works(day) ? "" : "off"}
              title={label(day)}
            >
              <small>{date(day).toLocaleDateString(locale, { weekday: "short" }).replace(/^ال/, "")}</small>
              <b>{date(day).getDate()}</b>
              <span className="sr">{label(day)}</span>
            </li>
          ))}
        </ol>
        {holiday && (
          <p className="hol-note">
            {label(holiday)}:{" "}
            {date(holiday).toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" })}
          </p>
        )}
      </div>
      <form className="track" onSubmit={submit} noValidate>
        <h2>{w.track}</h2>
        <label htmlFor="welcome-reference">{w.trackLead}</label>
        <div className="ref-line">
          <input
            id="welcome-reference"
            dir="ltr"
            value={reference}
            onChange={(event) => {
              setReference(event.target.value);
              setBad(false);
            }}
            placeholder="REQ-2026-000000"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={bad}
            aria-describedby="welcome-reference-note"
          />
          <i className="dots" aria-hidden="true" />
        </div>
        <p id="welcome-reference-note" role="status" className={bad ? "bad" : ""}>
          {bad ? w.bad : ""}
        </p>
        <button type="submit" className="act">
          {w.trackGo}
        </button>
      </form>
    </section>
  );
}

export function Faq() {
  const { l } = useWords();
  return (
    <section className="faq" aria-labelledby="faq-title">
      <div>
        <h2 id="faq-title">{l.faq.title}</h2>
        <p className="soft">{l.faq.lead}</p>
      </div>
      <div>
        {l.faq.items.map((item, i) => (
          <details key={i} name="faq" open={i === 0}>
            <summary>{item.q}</summary>
            <p>{item.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
