import { tx } from "@/lib/data-text";

import { Go, Way } from "./bits";
import { fill, useServices, useWords } from "./data";

/** A pierced brass lantern, the kind that hangs in an old Damascene hall. */
const Lamp = () => (
  <svg className="lamp" viewBox="0 0 120 250" aria-hidden="true">
    <defs>
      <linearGradient id="brass" x1="0" x2="1">
        <stop offset="0" stopColor="#6f4f1d" />
        <stop offset=".32" stopColor="#f3dc9f" />
        <stop offset=".58" stopColor="#b98e42" />
        <stop offset="1" stopColor="#5e4218" />
      </linearGradient>
      <radialGradient id="flame" cx=".5" cy=".55" r=".6">
        <stop offset="0" stopColor="#fff3c9" />
        <stop offset=".45" stopColor="#f2bf60" />
        <stop offset="1" stopColor="#8a5a1c" />
      </radialGradient>
    </defs>
    <path d="M60 0v88" stroke="#c79c4e" strokeWidth="2.6" strokeDasharray="7 3" />
    <path d="M60 82l7 9-7 9-7-9z" fill="url(#brass)" />
    <path d="M60 98c4 12 24 16 27 36H33c3-20 23-24 27-36z" fill="url(#brass)" />
    <path d="M28 134h64l-4 7H32z" fill="url(#brass)" />
    <path d="M32 141h56l10 42-18 34H40l-18-34z" fill="#2b1d0a" />
    <path className="lit" d="M32 141h56l10 42-18 34H40l-18-34z" fill="url(#flame)" />
    <g fill="none" stroke="#7a5419" strokeWidth="2.6" strokeLinejoin="miter">
      <path d="M32 141h56l10 42-18 34H40l-18-34zM22 183h76M47 141l-6 42 7 34M73 141l6 42-7 34" />
      <path
        strokeWidth="1.8"
        d="M50 152h20v20H50zM60 147.9L74.1 162 60 176.1 45.9 162zM60 188l10 12-10 12-10-12zM33 151l7 11-11 10M87 151l-7 11 11 10M30 188l11 9-4 14M90 188l-11 9 4 14"
      />
    </g>
    <path d="M40 217h40l-8 9H48zM60 226l5 8-5 14-5-14z" fill="url(#brass)" />
  </svg>
);
const Shut = () => (
  <div className="bay shut" aria-hidden="true">
    <div className="room">
      <i className="leaf-r" />
      <i className="leaf-l" />
    </div>
  </div>
);

/** "Every transaction has its door": an arcade of striped stone, and each department the administrator
 *  chose for this page behind its own two leaves. */
export function Departments() {
  const { l, w, lang, num } = useWords();
  const { services, featured } = useServices();
  const d = l.departments;
  const count = (n: number) =>
    lang === "ar" && n === 2 ? (
      w.eServices.two
    ) : (
      <>
        <b>{num(n)}</b> {n >= 3 && n <= 10 ? w.eServices.few : w.eServices.many}
      </>
    );
  return (
    <section className="departments paper" data-tone="page" aria-labelledby="dep-title">
      <div className="wide dep-head">
        <h2 id="dep-title">{d.title}</h2>
        <p className="soft">{d.lead}</p>
      </div>
      {featured.length > 0 && (
        <div className="arcade">
          <div className="bays" data-doors={featured.length}>
            <Shut />
            {featured.map((department) => (
              <div className="bay" key={department.id}>
                <div className="room">
                  <Lamp />
                  <div className="inside">
                    <h3>{tx(department)}</h3>
                    <p className="by">{tx(department, "authority")}</p>
                    <ul>
                      {services
                        .filter((s) => s.department_id === department.id)
                        .slice(0, 3)
                        .map((s) => (
                          <li key={s.id}>
                            <Way to={`/services/${s.id}`}>{tx(s)}</Way>
                          </li>
                        ))}
                    </ul>
                    <Way
                      className="enter"
                      to={`/services?department=${department.id}`}
                      label={fill(d.cardLabel, {
                        name: tx(department),
                        count: num(department.service_count),
                      })}
                    >
                      <span>{count(department.service_count)}</span>
                      <Go />
                    </Way>
                  </div>
                  <i className="leaf-r" aria-hidden="true" />
                  <i className="leaf-l" aria-hidden="true" />
                </div>
              </div>
            ))}
            <Shut />
          </div>
        </div>
      )}
      <Way className="line-btn" to="/services">
        {d.all}
        <Go />
      </Way>
    </section>
  );
}
