import { useState } from "react";

import type { CatalogService } from "@/api/contracts";
import { serverAsset } from "@/app/native/app-target";
import { useCatalogService } from "@/features/services/hooks";
import { tx } from "@/lib/data-text";

import { Go, Way } from "./bits";
import { useServices, useWords } from "./data";

/** The stamps of a service, shown while its row is under the pointer (read then, not before). */
function Stamps({ id }: { id: number }) {
  const stamps = useCatalogService(id).data?.service.stamps ?? [];
  return (
    <>
      {stamps
        .filter((stamp) => stamp.image_url)
        .map((stamp) => (
          <img key={stamp.stamp_type_id} src={serverAsset(stamp.image_url) ?? ""} alt="" />
        ))}
    </>
  );
}

function Row({ service }: { service: CatalogService }) {
  const { l, w, days, cost, num } = useWords();
  const [asked, setAsked] = useState(false);
  const free = service.is_free;
  return (
    <li onPointerEnter={() => setAsked(true)} onFocus={() => setAsked(true)}>
      <Way to={`/services/${service.id}`}>
        <span className="what">
          <b>{tx(service)}</b>
          <small>
            {tx(service, "department_name")}
            {w.comma}
            {service.available
              ? days(service.completion_days)
              : l.servicesIntro.unavailable.replace(" · ", "")}
          </small>
        </span>
        <i className="lead" aria-hidden="true" />
        <span className="glued" aria-hidden="true">
          {asked && <Stamps id={service.id} />}
        </span>
        <b className="cost">
          {free ? cost(service) : num(service.total_cost)}{" "}
          {!free && <small>{l.servicesIntro.currency}</small>}
        </b>
      </Way>
    </li>
  );
}

export function ServicesIntro() {
  const { l } = useWords();
  const { services } = useServices();
  const s = l.servicesIntro;
  return (
    <section className="intro" id="services" data-tone="velvet" aria-labelledby="intro-title">
      <i className="nightfall" aria-hidden="true" />
      <div className="wide intro-grid">
        <div className="intro-copy">
          <p className="gold-kick">{s.kicker}</p>
          <h2 id="intro-title">{s.title}</h2>
          <p className="soft">{s.lead}</p>
          <Way className="green big" to="/services">
            {l.hero.browse}
            <Go />
          </Way>
        </div>
        <div className="intro-view">
          <div className="mist" aria-hidden="true">
            <div className="mist-in">
              <i className="ridges" />
              <i className="fog one" />
              <i className="fog two" />
            </div>
          </div>
          <div className="ledger">
            <div className="ledger-head">
              <h3>{s.board}</h3>
              <Way to="/services">
                {s.allServices}
                <Go />
              </Way>
            </div>
            <ul>
              {services.slice(0, 6).map((service) => (
                <Row key={service.id} service={service} />
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
