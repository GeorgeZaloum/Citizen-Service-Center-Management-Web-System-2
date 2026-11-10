import { useEffect, useState, type RefObject } from "react";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const FINE_POINTER = "(hover: hover) and (pointer: fine)";

function matches(query: string): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.(query).matches;
}

/** True when the visitor asked the system for less motion. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => matches(REDUCED_MOTION));
  useEffect(() => {
    const media = window.matchMedia?.(REDUCED_MOTION);
    if (!media) return;
    const onChange = () => setReduced(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

/** Pointer effects run only with a mouse and without a reduced-motion request. */
export function pointerEffectsEnabled(): boolean {
  return matches(FINE_POINTER) && !matches(REDUCED_MOTION);
}

/**
 * Writes the pointer position over `ref` as CSS variables, once per frame:
 * `--mx`/`--my` in pixels (for spotlights) and `--px`/`--py` from -1 to 1 (for parallax).
 */
export function usePointerVars(ref: RefObject<HTMLElement>) {
  useEffect(() => {
    const element = ref.current;
    if (!element || !pointerEffectsEnabled()) return;
    let frame = 0;
    let event: PointerEvent | null = null;
    const apply = () => {
      frame = 0;
      if (!event) return;
      const rect = element.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      element.style.setProperty("--mx", `${x}px`);
      element.style.setProperty("--my", `${y}px`);
      element.style.setProperty("--px", ((x / rect.width) * 2 - 1).toFixed(3));
      element.style.setProperty("--py", ((y / rect.height) * 2 - 1).toFixed(3));
    };
    const onMove = (next: PointerEvent) => {
      event = next;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const onLeave = () => {
      element.style.setProperty("--px", "0");
      element.style.setProperty("--py", "0");
    };
    element.addEventListener("pointermove", onMove);
    element.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      element.removeEventListener("pointermove", onMove);
      element.removeEventListener("pointerleave", onLeave);
    };
  }, [ref]);
}

/** Sets `data-visible` on `ref` the first time it scrolls into view (for entrance animations). */
export function useRevealOnScroll(ref: RefObject<HTMLElement>) {
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (typeof IntersectionObserver === "undefined" || matches(REDUCED_MOTION)) {
      element.dataset.visible = "true";
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          element.dataset.visible = "true";
          observer.disconnect();
        }
      },
      // The root reaches far above the viewport, so a section skipped by a fast scroll still shows.
      { threshold: 0.1, rootMargin: "100000px 0px -40px 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
}
