import Box from "@mui/material/Box";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";

import { useColorMode } from "@/app/theme/ColorModeProvider";

import { EmblemModel, type EdgeStyle } from "./EmblemModel";
import { EmblemSvg } from "./EmblemSvg";
import { stageScroll } from "./stage-scroll";
import { useEmblemMode } from "./use-emblem-mode";
import { VelvetBackdrop } from "./VelvetBackdrop";

// The emblem on stage: the 3D eagle on moving velvet under a studio light (CC0 HDRI from Poly Haven),
// or its flat drawing when motion is reduced, WebGL is missing or the light mode is chosen.
// Interaction with the feathers (the governorates) comes in a later stage.

export interface EagleStageProps {
  /** Velvet behind the eagle (the hero) or transparent (inside another section). */
  backdrop?: boolean;
  /** On wide screens, move the eagle towards the end of the reading direction to leave room for text. */
  aside?: boolean;
  edge?: EdgeStyle;
  starGlow?: number;
  height?: number | string;
  /** Close-up factor (the lab page's ?zoom=). */
  zoom?: number;
  /** The hero's eagle: breathes, leans wide, and answers clicks (sparks, leaping stars). */
  playful?: boolean;
}

const HDRI = "/hdri/studio_small_09_1k.hdr";
const pointer = { x: 0, y: 0 };

function Environment() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    let disposed = false;
    let texture: THREE.Texture | null = null;
    new RGBELoader().load(HDRI, (hdr) => {
      if (disposed) return;
      texture = pmrem.fromEquirectangular(hdr).texture;
      scene.environment = texture;
      // The brightest softbox above and to the left of the emblem, like the reference photos.
      scene.environmentRotation = new THREE.Euler(0.25, 0.6, 0);
      hdr.dispose();
    });
    return () => {
      disposed = true;
      texture?.dispose();
      pmrem.dispose();
      scene.environment = null;
    };
  }, [gl, scene]);
  return null;
}

/** Fits the eagle to the view: towards the end of the reading direction on wide screens when `aside`,
 * in the top third on a phone (the hero's words take the lower part). */
function Placement({ aside, zoom = 1, children }: { aside: boolean; zoom?: number; children: ReactNode }) {
  const { viewport } = useThree();
  const wide = viewport.aspect > 1.25;
  const portrait = viewport.aspect < 0.9;
  const fit = Math.min(1, viewport.width / 7.6, viewport.height / 6.4);
  const scale = aside && wide ? fit * 0.82 : fit;
  // Towards the end of the reading direction, away from the text: left in Arabic, right in English.
  const towardsEnd = typeof document !== "undefined" && document.documentElement.dir === "ltr" ? 1 : -1;
  const x = aside && wide ? towardsEnd * viewport.width * 0.18 : 0;
  // On a phone the eagle sits in the top third, smaller, so the words below never run into its wings.
  const y = aside && portrait ? viewport.height * 0.26 : aside && wide ? -0.1 : 0;
  const group = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    if (!group.current) return;
    const progress = stageScroll.progress;
    group.current.position.y = THREE.MathUtils.damp(
      group.current.position.y,
      y + progress * viewport.height * 0.3,
      8,
      delta,
    );
    group.current.position.z = THREE.MathUtils.damp(group.current.position.z, progress * 1.6, 8, delta);
    group.current.rotation.x = THREE.MathUtils.damp(group.current.rotation.x, -progress * 0.35, 8, delta);
  });
  return (
    <group ref={group} position={[x, y, 0]} scale={(aside && portrait ? 0.62 : 1) * scale * zoom}>
      {children}
    </group>
  );
}

export function EagleStage({
  backdrop = true,
  aside = false,
  edge = "medal",
  starGlow = 0,
  height = "100%",
  zoom = 1,
  playful = false,
}: EagleStageProps) {
  const mode = useEmblemMode();
  const tone = useColorMode().mode;
  const frame = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);

  // Off screen the scene stops drawing, so the rest of the page scrolls without the GPU busy here.
  useEffect(() => {
    const element = frame.current;
    if (!element || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      rootMargin: "120px",
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const move = (event: PointerEvent) => {
      pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
      pointer.y = -(event.clientY / window.innerHeight) * 2 + 1;
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, []);

  return (
    <Box ref={frame} sx={{ position: "relative", width: "100%", height, overflow: "hidden" }}>
      {mode === "3d" ? (
        <Canvas
          frameloop={visible ? "always" : "never"}
          dpr={[1, 2]}
          camera={{ fov: 30, position: [0, 0, 15.5] }}
          gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.08 }}
          style={{ position: "absolute", inset: 0 }}
        >
          <Suspense fallback={null}>
            <Environment />
            <ambientLight intensity={0.15} />
            <directionalLight position={[-5, 7, 9]} intensity={2.4} color="#FFF3DC" />
            <directionalLight position={[6, 2, 6]} intensity={1.1} color="#FFE2B0" />
            <directionalLight position={[3, -5, 3]} intensity={0.4} color="#7FC4A4" />
            {backdrop && <VelvetBackdrop pointer={pointer} tone={tone} />}
            <Placement aside={aside} zoom={zoom}>
              <EmblemModel pointer={pointer} edge={edge} starGlow={starGlow} playful={playful} />
            </Placement>
          </Suspense>
        </Canvas>
      ) : (
        <Box
          sx={{
            position: "absolute",
            inset: 0,
            display: "grid",
            placeItems: aside ? { xs: "start center", md: "center start" } : "center",
            pt: aside ? { xs: 11, md: 0 } : 0,
            px: aside ? { md: "6%" } : 0,
            background: !backdrop
              ? "none"
              : tone === "light"
                ? "radial-gradient(ellipse at 40% 40%, #E3F0E8 0%, #B9D9C8 60%, #8FBFA6 100%)"
                : "radial-gradient(ellipse at 40% 40%, #0F3D33 0%, #061A15 60%, #03110D 100%)",
          }}
        >
          <Box sx={{ width: aside ? { xs: "60%", md: "46%" } : "min(86%, 900px)" }}>
            <EmblemSvg />
          </Box>
        </Box>
      )}
    </Box>
  );
}
