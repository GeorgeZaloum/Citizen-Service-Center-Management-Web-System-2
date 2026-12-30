import gsap from "gsap";
import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import Lenis from "lenis";
import { useEffect, useLayoutEffect, useRef, type DependencyList, type RefObject } from "react";

// Arabic rule: SplitText only by words or lines, never by characters (it would break the joined
// letters of the script).
// The scroll choreography of the public pages: GSAP (ScrollTrigger, SplitText, DrawSVG) on top of
// Lenis smooth scrolling. With "reduce motion" the scroll stays native and every animation jumps to
// its final state, so nothing is ever hidden behind a motion the person turned off.

gsap.registerPlugin(ScrollTrigger, SplitText, DrawSVGPlugin);

export { gsap, ScrollTrigger, SplitText };

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

let activeLenis: Lenis | null = null;

/** Smooth scrolling for the page while it is mounted, driven by GSAP's ticker so both stay in step. */
export function useSmoothScroll() {
  useEffect(() => {
    if (prefersReducedMotion()) return undefined;
    const lenis = new Lenis({ duration: 1.15, smoothWheel: true, wheelMultiplier: 0.9 });
    activeLenis = lenis;
    if (import.meta.env.DEV) (window as unknown as { __lenis?: Lenis }).__lenis = lenis;
    lenis.on("scroll", ScrollTrigger.update);
    const tick = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
      activeLenis = null;
    };
  }, []);
}

/** Scrolls to an element through the smooth scroller when there is one (links like /#track). */
export function scrollToElement(element: HTMLElement, immediate = false) {
  const offset = -72; // under the fixed header
  if (activeLenis) activeLenis.scrollTo(element, { offset, immediate, duration: 1.4 });
  else
    window.scrollTo({
      top: element.getBoundingClientRect().top + window.scrollY + offset,
      behavior: immediate ? "auto" : "smooth",
    });
}

/**
 * Runs GSAP code scoped to an element and reverts every tween and ScrollTrigger it made when the
 * component leaves. `setup` receives whether motion is reduced, to jump to the end state.
 */
export function useGsap(
  scope: RefObject<HTMLElement>,
  setup: (context: { reduced: boolean; root: HTMLElement }) => void,
  deps: DependencyList = [],
) {
  const setupRef = useRef(setup);
  setupRef.current = setup;
  useLayoutEffect(() => {
    const root = scope.current;
    if (!root) return undefined;
    const context = gsap.context(() => setupRef.current({ reduced: prefersReducedMotion(), root }), root);
    return () => context.revert();
    // The caller lists what should rebuild the animation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/**
 * Depth by scroll: every `[data-depth]` inside `root` drifts while it crosses the screen. A positive
 * depth (pixels) is a near layer that moves faster than the page, a negative one a far layer that
 * lags behind it, so stacked layers slide at different speeds and the page reads as deep. Call it
 * inside a `useGsap` setup, after checking reduced motion.
 */
export function parallax(root: HTMLElement) {
  // On a phone the screen is short and the layers stacked: the same depth would open gaps, so a
  // third of it is enough to feel.
  const scale = window.matchMedia("(max-width: 899px)").matches ? 0.35 : 1;
  gsap.utils.toArray<HTMLElement>("[data-depth]", root).forEach((layer) => {
    const depth = (Number(layer.dataset.depth) || 0) * scale;
    gsap.fromTo(
      layer,
      { y: depth },
      {
        y: -depth,
        ease: "none",
        scrollTrigger: { trigger: layer, start: "top bottom", end: "bottom top", scrub: true },
      },
    );
  });
}
