import { useSyncExternalStore } from "react";

// How the emblem is shown: in 3D, or flat (SVG) when motion is reduced, when WebGL is missing,
// or when the person chose the light performance mode (stored in this browser).

export type EmblemMode = "3d" | "flat";

const STORAGE_KEY = "csc.performance";
const listeners = new Set<() => void>();

function hasWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

let webgl: boolean | null = null;

function snapshot(): EmblemMode {
  if (typeof window === "undefined") return "flat";
  if (webgl === null) webgl = hasWebGL();
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let lite = false;
  try {
    lite = localStorage.getItem(STORAGE_KEY) === "lite";
  } catch {
    lite = false;
  }
  return webgl && !reduced && !lite ? "3d" : "flat";
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", listener);
  return () => {
    listeners.delete(listener);
    query.removeEventListener("change", listener);
  };
}

export function useEmblemMode(): EmblemMode {
  return useSyncExternalStore(subscribe, snapshot, () => "flat");
}

/** The performance switch in the header: "full" (3D, motion) or "lite" (flat, calm). */
export function setPerformanceMode(mode: "full" | "lite") {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // Storage unavailable: the choice lasts for this visit only.
  }
  listeners.forEach((listener) => listener());
}

export function isLiteMode(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === "lite";
  } catch {
    return false;
  }
}
