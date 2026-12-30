import Lenis from "lenis";

import { gsap, ScrollTrigger } from "@/lib/motion";

import { CUE } from "./flight";

// The smooth scroller of the welcome page, in step with GSAP. Without 3D and motion it stays native.
let lenis: Lenis | null = null;

export function startScroll(): () => void {
  const mine = new Lenis({ lerp: 0.11, anchors: false });
  lenis = mine;
  mine.on("scroll", ScrollTrigger.update);
  const tick = (t: number) => mine.raf(t * 1000);
  gsap.ticker.add(tick);
  gsap.ticker.lagSmoothing(0);
  return () => {
    gsap.ticker.remove(tick);
    mine.destroy();
    if (lenis === mine) lenis = null;
  };
}

export function holdScroll(held: boolean) {
  if (held) lenis?.stop();
  else lenis?.start();
}

export function goTo(top: number, immediate = false) {
  if (lenis) lenis.scrollTo(top, immediate ? { immediate: true, force: true } : { duration: 1.6 });
  else window.scrollTo({ top });
}

/** The governorates live inside the pinned journey scene: their place is a point along it. */
export function wingsTop(): number {
  const r = document.getElementById("journey")!.getBoundingClientRect();
  return window.scrollY + r.top + (r.height - window.innerHeight) * (CUE.open + 0.06);
}

// Addresses used elsewhere in the site (/#track, /#governorates, /#services-intro) keep working.
const ALIAS: Record<string, string> = { track: "today", governorates: "wings", "services-intro": "services" };

export function goToSection(name: string, flat: boolean, immediate = false) {
  const id = ALIAS[name] ?? name;
  const element = document.getElementById(id);
  if (!element) return;
  if (id === "wings" && !flat) goTo(wingsTop(), immediate);
  else
    goTo(
      window.scrollY + element.getBoundingClientRect().top - (id === "journey" || id === "today" ? 0 : 70),
      immediate,
    );
}

/** Runs a change as a page transition where the browser can (a plain change where it cannot). */
export function morph(kind: string, flat: boolean, change: () => void) {
  if (flat || typeof document.startViewTransition !== "function") return change();
  const html = document.documentElement;
  html.dataset.morph = kind;
  document
    .startViewTransition(async () => {
      change();
      await new Promise((done) => setTimeout(done, 40)); // React paints the change first
    })
    .finished.finally(() => {
      delete html.dataset.morph;
    });
}
