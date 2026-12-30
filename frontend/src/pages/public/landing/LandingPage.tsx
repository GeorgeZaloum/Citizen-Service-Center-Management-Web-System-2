import "@fontsource/kufam/arabic-600.css";
import "@fontsource/kufam/arabic-700.css";
import "@fontsource/kufam/latin-600.css";
import "@fontsource/kufam/latin-700.css";
import "@fontsource/noto-naskh-arabic/500.css";
import "@fontsource/noto-naskh-arabic/700.css";
import "@fontsource/aref-ruqaa/400.css";

import "./welcome.css";

import { useEffect, useLayoutEffect, useState } from "react";
import { Navigate, useLocation, useNavigationType } from "react-router-dom";

import { useSplashHold } from "@/app/splash";
import { useColorArea, useColorMode } from "@/app/theme/ColorModeProvider";
import { useEmblemMode } from "@/components/eagle/use-emblem-mode";
import { homeFor, useAuthStore } from "@/features/auth";
import { ScrollTrigger } from "@/lib/motion";

import { AuthDialogs, type AuthLocationState, type AuthMode } from "../AuthDialogs";
import { choreography, opening } from "./choreography";
import { useServices, useWords } from "./data";
import { Departments } from "./Departments";
import { feather, flight } from "./flight";
import { Footer } from "./Footer";
import { Header } from "./Header";
import { Hero } from "./Hero";
import { Identity } from "./Identity";
import { Journey } from "./Journey";
import { LifeEvents } from "./LifeEvents";
import { goTo, goToSection, holdScroll, startScroll } from "./scroll";
import { ServicesIntro } from "./ServicesIntro";
import { Stage } from "./Stage";
import { Faq, Today } from "./Today";
import { Wall } from "./Wall";

// The welcome page: one golden eagle flies through the whole of it. It comes out of the velvet, becomes
// the logo in the header, tells the meaning of the emblem, seals the paper of a request, spreads over the
// fourteen governorates and lands above the footer. Every service, department, governorate and tracking
// number leads to the project's own pages; login and registration open over this page, each with its address.
// Its styles (welcome.css) are all scoped to `.welcome`, so no other page is touched.

const AUTH: Record<string, AuthMode> = { "/login": "login", "/register": "register" };

/** Where the visitor was when they left by a link, so the browser's Back brings them to the same place. */
let left = 0;

function Welcome({ flat, auth }: { flat: boolean; auth: AuthMode | null }) {
  const { lang, w } = useWords();
  const { mode } = useColorMode();
  const { settled } = useServices();
  const { hash } = useLocation();
  const returning = useNavigationType() === "POP" && !hash;

  useLayoutEffect(() => {
    flight.day = mode === "dark" ? 0 : 1;
  }, [mode]);
  useEffect(() => {
    ScrollTrigger.refresh();
  }, [lang]);
  useEffect(() => holdScroll(auth !== null), [auth]);

  useEffect(() => {
    const html = document.documentElement;
    html.toggleAttribute("data-flat", flat);
    const stop = flat ? undefined : startScroll();
    const quiet = flat ? undefined : opening();
    const remember = () => {
      left = scrollY;
    };
    addEventListener("scroll", remember, { passive: true });
    return () => {
      removeEventListener("scroll", remember);
      quiet?.();
      stop?.();
      ["data-flat", "data-docked", "data-asleep"].forEach((name) => html.removeAttribute(name));
      document.body.style.cursor = "";
    };
  }, [flat]);

  // The loading screen waits for the catalog and the fonts, so the page is measured once, in its final shape.
  const [lettered, setLettered] = useState(!document.fonts);
  useEffect(() => {
    void document.fonts?.ready.then(() => setLettered(true));
  }, []);
  useSplashHold(!settled || !lettered);

  // The scroll scenes are measured on the finished page: after the catalog has answered (or failed).
  useEffect(() => {
    if (!settled) return undefined;
    return flat ? undefined : choreography();
  }, [settled, flat]);
  useEffect(() => {
    if (!settled) return undefined;
    const target = hash.slice(1);
    const back = returning ? left : 0;
    if (!target) {
      if (back) goTo(back, true);
      else if (scrollY && !auth) goTo(0, true);
      return undefined;
    }
    const timer = setTimeout(() => goToSection(target, flat, true), 120);
    return () => clearTimeout(timer);
    // Read once when the page is ready, and again only for a new address.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settled, hash]);

  return (
    <div className="welcome">
      <a className="skip" href="#main-content">
        {w.skip}
      </a>
      {flat ? (
        <div className="wall still" />
      ) : (
        <>
          <Wall mode={mode} />
          <div className="dusk" />
        </>
      )}
      <Header flat={flat} />
      <main id="main-content">
        <div className="act-one">
          <Hero flat={flat} />
          <ServicesIntro />
          <Departments />
          <Identity flat={flat} />
          <LifeEvents />
        </div>
        <Journey flat={flat} />
        <div className="act-three" data-tone="page">
          <Today />
          <Faq />
        </div>
      </main>
      <Footer flat={flat} />
      {!flat && <Stage lang={lang} onFeather={(i) => feather.pick(i)} />}
    </div>
  );
}

export default function LandingPage() {
  useColorArea("public");
  const flat = useEmblemMode() === "flat";
  const { pathname, state } = useLocation();
  const auth = AUTH[pathname] ?? null;
  const user = useAuthStore((store) => store.user);
  const status = useAuthStore((store) => store.status);
  const checking = status === "idle" || status === "loading";

  // Login and registration are for visitors (UC-01 and UC-02 preconditions).
  if (auth && user && status === "authenticated")
    return <Navigate to={(state as AuthLocationState | null)?.from ?? homeFor(user)} replace />;
  return (
    <>
      {/* Rebuilt as a whole when the 3D view is switched on or off. */}
      <Welcome key={flat ? "flat" : "3d"} flat={flat} auth={auth} />
      <AuthDialogs mode={checking || user ? null : auth} />
    </>
  );
}
