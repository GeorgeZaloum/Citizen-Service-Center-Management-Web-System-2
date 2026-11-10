import Box, { type BoxProps } from "@mui/material/Box";
import { useEffect, useRef } from "react";

import { pointerEffectsEnabled } from "@/hooks/use-pointer-effects";

interface TiltCardProps extends BoxProps {
  /** Largest rotation in degrees at the card edges. */
  max?: number;
  /** A light reflection that follows the pointer. */
  glare?: boolean;
  /** Pixels the card rises toward the viewer while hovered. */
  lift?: number;
}

/**
 * A card that turns in 3D toward the pointer. Children marked with `data-depth="N"` float N
 * pixels above the card surface, so icons and numbers appear layered.
 */
export function TiltCard({ max = 10, glare = true, lift = 18, children, sx, ...props }: TiltCardProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element || !pointerEffectsEnabled()) return;
    let frame = 0;
    let target = { x: 0, y: 0, active: false };
    const apply = () => {
      frame = 0;
      const rotateX = target.active ? -target.y * max : 0;
      const rotateY = target.active ? target.x * max : 0;
      element.style.setProperty("--tilt-x", `${rotateX.toFixed(2)}deg`);
      element.style.setProperty("--tilt-y", `${rotateY.toFixed(2)}deg`);
      element.style.setProperty("--tilt-z", target.active ? `${lift}px` : "0px");
      element.style.setProperty("--glare-x", `${((target.x + 1) / 2) * 100}%`);
      element.style.setProperty("--glare-y", `${((target.y + 1) / 2) * 100}%`);
      element.style.setProperty("--glare-o", target.active ? "1" : "0");
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const onMove = (event: PointerEvent) => {
      const rect = element.getBoundingClientRect();
      target = {
        x: ((event.clientX - rect.left) / rect.width) * 2 - 1,
        y: ((event.clientY - rect.top) / rect.height) * 2 - 1,
        active: true,
      };
      schedule();
    };
    const onLeave = () => {
      target = { x: 0, y: 0, active: false };
      schedule();
    };
    element.addEventListener("pointermove", onMove);
    element.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      element.removeEventListener("pointermove", onMove);
      element.removeEventListener("pointerleave", onLeave);
    };
  }, [max, lift]);

  return (
    <Box sx={{ perspective: "1000px", height: "100%" }}>
      <Box
        ref={ref}
        {...props}
        sx={[
          {
            position: "relative",
            height: "100%",
            transformStyle: "preserve-3d",
            transform:
              "rotateX(var(--tilt-x, 0deg)) rotateY(var(--tilt-y, 0deg)) translateZ(var(--tilt-z, 0px))",
            transition: "transform 400ms cubic-bezier(0.2, 0, 0, 1), box-shadow 400ms",
            willChange: "transform",
            "& [data-depth]": { transition: "transform 400ms cubic-bezier(0.2, 0, 0, 1)" },
            "&:hover [data-depth='20']": { transform: "translateZ(20px)" },
            "&:hover [data-depth='40']": { transform: "translateZ(40px)" },
            "&:hover [data-depth='60']": { transform: "translateZ(60px)" },
          },
          ...(Array.isArray(sx) ? sx : [sx]),
        ]}
      >
        {children}
        {glare && (
          <Box
            aria-hidden="true"
            sx={{
              position: "absolute",
              inset: 0,
              borderRadius: "inherit",
              pointerEvents: "none",
              opacity: "var(--glare-o, 0)",
              transition: "opacity 300ms",
              background:
                "radial-gradient(circle at var(--glare-x, 50%) var(--glare-y, 50%), rgba(255,255,255,0.28), transparent 55%)",
              mixBlendMode: "soft-light",
            }}
          />
        )}
      </Box>
    </Box>
  );
}
