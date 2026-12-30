import { useEffect, useState, type MouseEvent } from "react";
import { Link } from "react-router-dom";

import { useColorMode } from "@/app/theme/ColorModeProvider";
import { EagleMark } from "@/components/eagle/EagleMark";
import { setPerformanceMode } from "@/components/eagle/use-emblem-mode";
import { homeFor, useCurrentUser } from "@/features/auth";
import { setLanguage } from "@/i18n";

import { Icon } from "./bits";
import { useCenterName, useWords } from "./data";
import { goTo, goToSection, morph } from "./scroll";

/** The header takes the tone of whatever is under it: velvet, paper, or the photograph of a governorate. */
export function Header({ flat }: { flat: boolean }) {
  const { lang, l, w } = useWords();
  const name = useCenterName();
  const { mode, toggle } = useColorMode();
  const user = useCurrentUser();
  const [on, setOn] = useState("hero");
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    const html = document.documentElement;
    const look = () => {
      const end = html.scrollHeight - innerHeight * 1.12;
      html.toggleAttribute("data-end", scrollY > end - innerHeight * 1.1);
      const wings = document.querySelector(".wings")?.getBoundingClientRect();
      const journey = document.getElementById("journey")?.getBoundingClientRect();
      if (!wings || !journey) return;
      const country = flat
        ? wings.top < 60 && wings.bottom > 60
        : -journey.top / (journey.height - innerHeight) > 0.77 && wings.bottom > 60;
      const under =
        [...document.querySelectorAll<HTMLElement>("[data-tone]")].find((x) => {
          const r = x.getBoundingClientRect();
          return r.top <= 40 && r.bottom > 40;
        })?.dataset.tone ?? "wall";
      setOn(
        scrollY > end
          ? "wall"
          : country
            ? "photo"
            : under === "hero" && scrollY > innerHeight * 0.5
              ? "velvet"
              : under,
      );
    };
    look();
    addEventListener("scroll", look, { passive: true });
    return () => {
      removeEventListener("scroll", look);
      html.removeAttribute("data-end");
    };
  }, [flat]);

  const flip = (event: MouseEvent<HTMLElement>) => {
    const r = event.currentTarget.getBoundingClientRect();
    const style = document.documentElement.style;
    style.setProperty("--mx", `${r.left + r.width / 2}px`);
    style.setProperty("--my", `${r.top + r.height / 2}px`);
    morph("sun", flat, toggle);
  };
  const three = () => {
    setMenu(false);
    setPerformanceMode(flat ? "full" : "lite");
  };
  const threeLabel = flat ? l.header.liteOn : l.header.liteOff;
  const account = user
    ? { to: homeFor(user), label: l.header.myAccount }
    : { to: "/login", label: l.header.login };

  return (
    <header className={`head on-${on}${menu ? " menu-open" : ""}`}>
      <Link
        className="brand"
        to="/"
        aria-label={l.header.homeLabel}
        onClick={(event) => {
          event.preventDefault();
          goTo(0);
        }}
      >
        <i className="nest" data-eagle="brand">
          <EagleMark size={46} />
        </i>
        <span>
          <span className="long">{name.long}</span>
          <span className="short">{name.short}</span>
          <small>{w.country}</small>
        </span>
      </Link>
      <nav id="welcome-nav" aria-label={l.header.navLabel}>
        {w.nav.map(([id, label]) => (
          <a
            key={id}
            href={`#${id}`}
            onClick={(event) => {
              event.preventDefault();
              setMenu(false);
              goToSection(id, flat);
            }}
          >
            {label}
          </a>
        ))}
        <button type="button" className="in-menu" onClick={three}>
          {threeLabel}
        </button>
        <Link className="in-menu" to={account.to} onClick={() => setMenu(false)}>
          {account.label}
        </Link>
      </nav>
      <div className="tools">
        <button
          type="button"
          onClick={() => morph("fade", flat, () => setLanguage(lang === "ar" ? "en" : "ar"))}
          lang={lang === "ar" ? "en" : "ar"}
          aria-label={w.otherLabel}
        >
          {w.other}
        </button>
        <button
          type="button"
          className={flat ? "three off" : "three"}
          onClick={three}
          aria-pressed={!flat}
          aria-label={l.header.liteLabel}
          title={threeLabel}
        >
          <Icon name="three" size={23} />
        </button>
        <button type="button" onClick={flip} aria-label={mode === "dark" ? w.day : w.night}>
          <svg viewBox="0 0 24 24" width="21" aria-hidden="true">
            {mode === "dark" ? (
              <path
                d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4m0-12.8L17 7M7 17l-1.4 1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            ) : (
              <path
                d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
            )}
          </svg>
        </button>
        <Link className="sign" to={account.to}>
          {account.label}
        </Link>
        <button
          type="button"
          className="burger"
          aria-expanded={menu}
          aria-controls="welcome-nav"
          aria-label={w.menu}
          onClick={() => setMenu(!menu)}
        >
          <Icon name="menu" size={26} />
        </button>
      </div>
    </header>
  );
}
