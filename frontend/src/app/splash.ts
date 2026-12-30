import { useLayoutEffect } from "react";

// The loading screen of every full page load (index.html draws it, before any script runs). It covers the
// page while it is built and measured: at least two seconds, then until nothing holds it any more (the
// session, a loading sign on the page, the welcome page's 3D scene), so a page appears finished and does
// not move under the visitor. A slow or failed request never keeps it: it leaves after LONGEST at most.

export const SHORTEST = 2000;
export const LONGEST = 9000;
const FADE = 450;

const holds = new Set<symbol>();
const waiting = new Set<() => void>();
let open = false;
let started = false;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Without the screen (tests, a page that does not draw it) everything counts as open. */
export const splashOpen = () => open || !document.getElementById("splash");

function leave() {
  const screen = document.getElementById("splash");
  if (open) return;
  open = true;
  document.getElementById("root")?.removeAttribute("inert");
  waiting.forEach((tell) => tell());
  waiting.clear();
  if (!screen) return;
  screen.classList.add("gone");
  setTimeout(() => screen.remove(), FADE);
}

/** Closes the screen once nothing holds it; the short wait lets the next step take its own hold first. */
function check() {
  clearTimeout(timer);
  if (open || !started || holds.size) return;
  timer = setTimeout(leave, Math.max(120, SHORTEST - performance.now()));
}

/** Called once, when the application starts. */
export function startSplash() {
  if (started || !document.getElementById("splash")) return;
  started = true;
  // Behind the screen nothing can be clicked, reached with Tab or read aloud.
  document.getElementById("root")?.setAttribute("inert", "");
  setTimeout(leave, Math.max(0, LONGEST - performance.now()));
  check();
}

/** Keeps the screen until the returned function is called. */
export function holdSplash(): () => void {
  if (open) return () => undefined;
  const hold = Symbol("hold");
  holds.add(hold);
  clearTimeout(timer);
  return () => {
    if (holds.delete(hold)) check();
  };
}

/** Runs once the screen has left (at once when it already has); returns what cancels it. */
export function whenSplashOpen(tell: () => void): () => void {
  if (splashOpen()) {
    tell();
    return () => undefined;
  }
  waiting.add(tell);
  return () => void waiting.delete(tell);
}

/** Holds the screen while `busy` (or while the component is mounted). */
export function useSplashHold(busy = true) {
  useLayoutEffect(() => (busy ? holdSplash() : undefined), [busy]);
}
