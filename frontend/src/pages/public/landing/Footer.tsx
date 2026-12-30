import { useCenterSettings } from "@/features/center-settings/hooks";
import { tx } from "@/lib/data-text";

import { Way } from "./bits";
import { fill, useCenterName, useServices, useWords, week } from "./data";
import { goToSection } from "./scroll";
import { WingEagle } from "./WingEagle";

export function Footer({ flat }: { flat: boolean }) {
  const { l, w } = useWords();
  const { departments } = useServices();
  const center = useCenterSettings().data;
  const name = useCenterName();
  const f = l.footer;
  const section = (id: string, label: string) => (
    <a
      href={`#${id}`}
      onClick={(event) => {
        event.preventDefault();
        goToSection(id, flat);
      }}
    >
      {label}
    </a>
  );
  return (
    <footer>
      <div className="perch" data-eagle="foot">
        {flat && <WingEagle active={-1} />}
      </div>
      <p className="new" lang="ar">
        {w.newSyria}
      </p>
      <Way className="act" to="/services">
        {w.end}
      </Way>
      <div className="foot-grid">
        <p className="foot-about">
          <b>{name.long}</b>
          {tx(center, "about")}
        </p>
        <div>
          <h3>{f.contact}</h3>
          <dl>
            <div>
              <dt>{w.hours}</dt>
              <dd>
                {center
                  ? fill(w.hoursValue, {
                      days: week(center.weekend_days ?? [], l),
                      start: center.work_start.slice(0, 5),
                      end: center.work_end.slice(0, 5),
                    })
                  : "—"}
              </dd>
            </div>
            <div>
              <dt>{f.address}</dt>
              <dd>{tx(center, "address") || "—"}</dd>
            </div>
            <div>
              <dt>{f.phone}</dt>
              <dd>
                <bdi dir="ltr">{center?.contact_phones || "—"}</bdi>
              </dd>
            </div>
          </dl>
        </div>
        <div>
          <h3>{f.departments}</h3>
          <ul>
            {departments.slice(0, 8).map((department) => (
              <li key={department.id}>
                <Way to={`/services?department=${department.id}`}>{tx(department)}</Way>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3>{f.links}</h3>
          <ul>
            <li>
              <Way to="/services">{f.catalog}</Way>
            </li>
            <li>{section("wings", f.governorates)}</li>
            <li>{section("today", f.track)}</li>
            <li>
              <Way to="/register">{f.register}</Way>
            </li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
