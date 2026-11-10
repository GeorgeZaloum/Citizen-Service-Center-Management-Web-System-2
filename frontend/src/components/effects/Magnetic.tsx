import Box from "@mui/material/Box";
import { useEffect, useRef, type ReactNode } from "react";

import { pointerEffectsEnabled } from "@/hooks/use-pointer-effects";

/** Pulls its child a few pixels toward the pointer while the pointer is near it. */
export function Magnetic({ children, strength = 0.25 }: { children: ReactNode; strength?: number }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element || !pointerEffectsEnabled()) return;
    const onMove = (event: PointerEvent) => {
      const rect = element.getBoundingClientRect();
      const x = event.clientX - (rect.left + rect.width / 2);
      const y = event.clientY - (rect.top + rect.height / 2);
      element.style.transform = `translate3d(${x * strength}px, ${y * strength}px, 0)`;
    };
    const onLeave = () => {
      element.style.transform = "";
    };
    element.addEventListener("pointermove", onMove);
    element.addEventListener("pointerleave", onLeave);
    return () => {
      element.removeEventListener("pointermove", onMove);
      element.removeEventListener("pointerleave", onLeave);
    };
  }, [strength]);

  return (
    <Box
      ref={ref}
      sx={{
        display: "inline-flex",
        transition: "transform 350ms cubic-bezier(0.2, 0, 0, 1)",
        "& > *": { width: "100%" },
      }}
    >
      {children}
    </Box>
  );
}
