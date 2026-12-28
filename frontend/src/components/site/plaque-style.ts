import { useEffect, type RefObject } from "react";

import { gsap, prefersReducedMotion } from "@/lib/motion";

// The public site's card: an official plaque. Velvet, an engraved double gold rule with corner
// brackets, the sign drawn in a thin gold frame (never glossy 3D). Only while the pointer is over a
// plaque does it lean gently towards the pointer and a soft gold light follow it; it settles back
// when the pointer leaves. No motion at rest, none with reduced motion, none on touch.

export const PLAQUE = {
  gold: "#D9BF85",
  line: "rgba(217,191,133,0.30)",
  ivory: "#F2ECDD",
  muted: "#B9C4BC",
} as const;

/** A block with a fixed number of lines, so plaques side by side keep the same height. */
export const lines = (count: number, lineHeight: number) => ({
  display: "-webkit-box",
  WebkitLineClamp: count,
  WebkitBoxOrient: "vertical" as const,
  overflow: "hidden",
  lineHeight,
  minHeight: `${count * lineHeight}em`,
});

/** The plaque itself (put `data-plaque` on the element that should lean). */
export const plaqueSx = {
  "--rx": "0deg",
  "--ry": "0deg",
  "--mx": "50%",
  "--my": "0%",
  "--lit": "0",
  position: "relative",
  display: "flex",
  flexDirection: "column",
  height: "100%",
  color: PLAQUE.ivory,
  textDecoration: "none",
  borderRadius: "14px",
  overflow: "hidden",
  isolation: "isolate",
  transform: "perspective(1200px) rotateX(var(--rx)) rotateY(var(--ry))",
  bgcolor: "#0B2A22",
  backgroundImage:
    "radial-gradient(120% 70% at 50% 0%, rgba(27,84,70,0.65), transparent 70%), linear-gradient(180deg, #0D2E25, #071D17)",
  border: `1px solid ${PLAQUE.line}`,
  boxShadow: "0 40px 70px -35px rgba(0,0,0,0.85)",
  transition: "border-color 300ms",
  // The engraved inner rule, a few pixels inside the edge: a certificate's double frame.
  "&::before": {
    content: '""',
    position: "absolute",
    inset: 6,
    borderRadius: "10px",
    border: "1px solid rgba(217,191,133,0.14)",
    pointerEvents: "none",
  },
  // The light that follows the pointer while it is over the plaque.
  "&::after": {
    content: '""',
    position: "absolute",
    inset: 0,
    zIndex: -1,
    background:
      "radial-gradient(420px circle at var(--mx) var(--my), rgba(232,207,149,0.16), transparent 65%)",
    opacity: "var(--lit)",
    pointerEvents: "none",
  },
  "&:hover, &:focus-visible": { borderColor: "rgba(217,191,133,0.55)" },
  "&:hover .plaque-corner, &:focus-visible .plaque-corner": { opacity: 1 },
  "&:hover [data-go], &:focus-visible [data-go]": { translate: "-6px 0" },
  "[dir='ltr'] &:hover [data-go], [dir='ltr'] &:focus-visible [data-go]": { translate: "6px 0" },
  "&:hover [data-rule], &:focus-visible [data-rule]": { transform: "scaleX(1)" },
  "&:focus-visible": { outline: `2px solid ${PLAQUE.gold}`, outlineOffset: 6 },
} as const;

/**
 * The hover: every `[data-plaque]` inside `root` leans towards the pointer and lights where it is,
 * only while the pointer is over it, easing in and settling back on leave.
 */
export function usePlaqueHover(root: RefObject<HTMLElement | null>, deps: unknown[] = []) {
  useEffect(() => {
    const element = root.current;
    if (!element || prefersReducedMotion()) return undefined;
    const plaques = Array.from(element.querySelectorAll<HTMLElement>("[data-plaque]"));
    const cleanups = plaques.map((plaque) => {
      const lean = { rx: 0, ry: 0, mx: 50, my: 0, lit: 0 };
      const write = () => {
        plaque.style.setProperty("--rx", `${lean.rx.toFixed(2)}deg`);
        plaque.style.setProperty("--ry", `${lean.ry.toFixed(2)}deg`);
        plaque.style.setProperty("--mx", `${lean.mx.toFixed(1)}%`);
        plaque.style.setProperty("--my", `${lean.my.toFixed(1)}%`);
        plaque.style.setProperty("--lit", lean.lit.toFixed(2));
      };
      const to = (values: Partial<typeof lean>, duration: number) =>
        gsap.to(lean, { ...values, duration, ease: "power3.out", overwrite: "auto", onUpdate: write });
      const move = (event: PointerEvent) => {
        if (event.pointerType === "touch") return;
        const box = plaque.getBoundingClientRect();
        const px = (event.clientX - box.left) / box.width;
        const py = (event.clientY - box.top) / box.height;
        to({ ry: (px - 0.5) * 7, rx: (0.5 - py) * 5, mx: px * 100, my: py * 100, lit: 1 }, 0.6);
      };
      const leave = () => to({ rx: 0, ry: 0, lit: 0 }, 0.9);
      plaque.addEventListener("pointermove", move);
      plaque.addEventListener("pointerleave", leave);
      return () => {
        plaque.removeEventListener("pointermove", move);
        plaque.removeEventListener("pointerleave", leave);
        gsap.killTweensOf(lean);
      };
    });
    return () => cleanups.forEach((cleanup) => cleanup());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
