import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";

import { holdSplash } from "@/app/splash";
import { EmblemModel } from "@/components/eagle/EmblemModel";
import type { Language } from "@/i18n";
import { CUE, flight, pose } from "./flight";
import { Title } from "./Title";

const pointer = { x: 0, y: 0 };
const VIEW = 2 * 15.5 * Math.tan((15 * Math.PI) / 180);

/** Keeps the loading screen until the scene has its light and has been drawn a few times. */
function Curtain() {
  const release = useRef<(() => void) | null>(null),
    drawn = useRef(0);
  useEffect(() => {
    release.current = holdSplash();
    return () => release.current?.();
  }, []);
  useFrame(({ scene }) => {
    if (scene.environment && drawn.current < 6 && ++drawn.current === 6) release.current?.();
  });
  return null;
}

function Light() {
  const { gl, scene, camera } = useThree();
  // Everything is made ready while the page opens, so nothing has to be built in the middle of a scroll.
  useEffect(() => {
    const id = setTimeout(() => void gl.compileAsync(scene, camera), 1500);
    return () => clearTimeout(id);
  }, [gl, scene, camera]);
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    let texture: THREE.Texture | null = null,
      off = false;
    new RGBELoader().load("/hdri/studio_small_09_1k.hdr", (hdr) => {
      if (off) return;
      texture = pmrem.fromEquirectangular(hdr).texture;
      scene.environment = texture;
      scene.environmentRotation = new THREE.Euler(0.25, 0.6, 0);
      hdr.dispose();
    });
    return () => {
      off = true;
      texture?.dispose();
      pmrem.dispose();
      scene.environment = null;
    };
  }, [gl, scene]);
  return null;
}

function Traveller({ onFeather }: { onFeather: (i: number) => void }) {
  const group = useRef<THREE.Group>(null);
  const last = useRef({ x: 0, y: 0 }),
    was = useRef(0);
  useFrame((state, delta) => {
    const g = group.current;
    if (!g) return;
    const p = pose();
    g.visible = flight.at !== "brand" || flight.travelling; // docked: the drawn logo stands in
    const u = VIEW / innerHeight,
      s = (p.w * u) / 6.8,
      d = Math.min(delta, 0.05);
    g.position.set(
      (p.x - innerWidth / 2) * u,
      -(p.y - innerHeight / 2) * u - 0.37 * s,
      flight.travelling ? 0.6 : 0,
    );
    g.scale.setScalar(s);
    // It banks into the turn and beats its wings the faster it flies.
    const vx = (p.x - last.current.x) / innerWidth / Math.max(d, 0.008),
      vy = Math.abs(p.y - last.current.y) / innerHeight / Math.max(d, 0.008);
    last.current = { x: p.x, y: p.y };
    const fast = flight.travelling ? Math.min(1, Math.hypot(vx, vy) * 0.9) : 0;
    flight.speed = THREE.MathUtils.damp(flight.speed, fast, 4, d);
    g.rotation.z = THREE.MathUtils.damp(
      g.rotation.z,
      flight.travelling ? THREE.MathUtils.clamp(-vx * 0.35, -0.35, 0.35) : 0,
      4,
      d,
    );
    g.rotation.y = THREE.MathUtils.damp(
      g.rotation.y,
      flight.travelling ? THREE.MathUtils.clamp(vx * 0.6, -0.6, 0.6) : 0,
      4,
      d,
    );
    const calm =
      flight.at === "seal" || flight.at === "brand"
        ? 0
        : flight.at === "wings" || flight.at === "identity"
          ? 0.45
          : 1;
    pointer.x = THREE.MathUtils.damp(pointer.x, mouse.x * calm, 5, d);
    pointer.y = THREE.MathUtils.damp(pointer.y, mouse.y * calm, 5, d);
    // The feathers: first a wave of light from the body to the wing tips, then the chosen one stays.
    const on = flight.journey > CUE.open - 0.03 && flight.at === "wings";
    const story = flight.at === "identity" && !flight.travelling;
    if (flight.beat !== was.current) {
      was.current = flight.beat;
      flight.told = 0;
    }
    flight.told += Math.min(delta, 0.2);
    flight.wave = on ? Math.min(flight.wave + Math.min(delta, 0.2) * 0.75, 2) : 0;
    for (let i = 0; i < 14; i += 1) {
      const order = (6 - (i % 7)) / 7;
      const wave = on ? Math.max(0, 1 - Math.abs(flight.wave - 0.15 - order * 0.85) * 4.5) : 0;
      const chosen =
        on && flight.wave > 1.05 ? (i === flight.target ? 1 : flight.group.includes(i) ? 0.85 : 0) : 0;
      // In the identity story the wings light one feather after another, from the body to the tips.
      const told = story && flight.beat === 1 && flight.told > order * 0.9 ? 1 : 0;
      flight.lit[i + 1] = THREE.MathUtils.damp(
        flight.lit[i + 1],
        Math.max(wave * 0.85, chosen, told),
        chosen ? 7 : 5,
        d,
      );
    }
    for (let i = 14; i < 19; i += 1)
      flight.lit[i + 1] = THREE.MathUtils.damp(
        flight.lit[i + 1],
        story && flight.beat === 2 && flight.told > (i - 14) * 0.16
          ? 1.1
          : on && flight.wave > 1.05 && flight.group.includes(i)
            ? 1.1
            : 0,
        5,
        d,
      );
    flight.stars = THREE.MathUtils.damp(flight.stars, story && flight.beat === 0 ? 0.75 : 0, 4, d);
    flight.dim.value = THREE.MathUtils.damp(
      flight.dim.value,
      on ? 1 : story && flight.beat > 0 ? 0.6 : 0,
      3,
      d,
    );
    void state;
  });
  return (
    <group ref={group}>
      <EmblemModel pointer={pointer} playful onFeather={onFeather} light={flight} />
    </group>
  );
}

/** The clerk's rubber stamp: comes down on the paper, presses, and leaves "قيد المعالجة" behind. */
function RubberStamp() {
  const group = useRef<THREE.Group>(null);
  const handle = useMemo(
    () =>
      new THREE.LatheGeometry(
        [
          [0, 1.95],
          [0.2, 1.93],
          [0.33, 1.8],
          [0.38, 1.6],
          [0.33, 1.38],
          [0.2, 1.15],
          [0.15, 0.85],
          [0.18, 0.6],
          [0.3, 0.42],
          [0.34, 0.36],
        ].map(([r, y]) => new THREE.Vector2(r, y)),
        48,
      ),
    [],
  );
  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const t = (flight.journey - (CUE.ink - 0.05)) / 0.09; // 0 … 1, the contact at .555
    g.visible = t > 0 && t < 1;
    if (!g.visible) return;
    const r = document.querySelector(".ink-spot")!.getBoundingClientRect(),
      u = VIEW / innerHeight,
      s = (r.width * u) / 2.3;
    const away =
      Math.abs(t - 0.555) < 0.05
        ? 0
        : t < 0.555
          ? ((0.505 - t) / 0.505) ** 1.6
          : ((t - 0.605) / 0.395) ** 1.5;
    g.position.set(
      (r.left + r.width / 2 - innerWidth / 2) * u - away * 3.4,
      -(r.top + r.height / 2 - innerHeight / 2) * u + away * 5.5,
      0.1 + away * 3,
    );
    g.rotation.set(Math.PI / 2 - 0.5 - away * 0.5, 0.2 * away, 0.19 - away * 0.5, "ZYX");
    g.scale.setScalar(s);
  });
  return (
    <group ref={group} visible={false}>
      <mesh geometry={handle}>
        <meshPhysicalMaterial
          color="#5a2414"
          roughness={0.36}
          clearcoat={0.9}
          clearcoatRoughness={0.2}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh position={[0, 0.38, 0]}>
        <cylinderGeometry args={[0.37, 0.37, 0.09, 48]} />
        <meshStandardMaterial color="#e3bd6c" metalness={1} roughness={0.25} />
      </mesh>
      <mesh position={[0, 0.2, 0]}>
        <boxGeometry args={[2.3, 0.28, 0.72]} />
        <meshPhysicalMaterial color="#43180d" roughness={0.8} envMapIntensity={0.45} clearcoat={0.12} />
      </mesh>
      <mesh position={[0, 0.03, 0]}>
        <boxGeometry args={[2.22, 0.1, 0.66]} />
        <meshStandardMaterial color="#5e1a2f" roughness={0.9} />
      </mesh>
    </group>
  );
}

const mouse = { x: 0, y: 0 };

export function Stage({ lang, onFeather }: { lang: Language; onFeather: (i: number) => void }) {
  const [awake, setAwake] = useState(true);
  useEffect(() => {
    const move = (e: PointerEvent) => {
      mouse.x = (e.clientX / innerWidth) * 2 - 1;
      mouse.y = 1 - (e.clientY / innerHeight) * 2;
    };
    addEventListener("pointermove", move, { passive: true });
    // Docked in the header the drawing takes over and the 3D scene sleeps.
    let id = 0,
      was: boolean | null = null;
    const watch = () => {
      pose();
      const stamping = Math.abs(flight.journey - CUE.ink) < 0.06;
      const docked = flight.at === "brand" && !flight.travelling;
      if (docked !== was) {
        was = docked;
        document.documentElement.toggleAttribute("data-docked", docked);
      }
      document.documentElement.toggleAttribute("data-asleep", docked && !stamping);
      setAwake(!docked || stamping);
      id = requestAnimationFrame(watch);
    };
    watch();
    return () => {
      removeEventListener("pointermove", move);
      cancelAnimationFrame(id);
    };
  }, []);
  return (
    <div className="stage" aria-hidden="true">
      <Canvas
        frameloop={awake ? "always" : "never"}
        dpr={[1, 1.5]}
        camera={{ fov: 30, position: [0, 0, 15.5] }}
        gl={{
          antialias: true,
          alpha: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
        }}
        eventSource={document.getElementById("root")!}
        eventPrefix="client"
        style={{ pointerEvents: "none" }}
      >
        <Suspense fallback={null}>
          <Curtain />
          <Light />
          <ambientLight intensity={0.15} />
          <directionalLight position={[-5, 7, 9]} intensity={2.4} color="#FFF3DC" />
          <directionalLight position={[6, 2, 6]} intensity={1.1} color="#FFE2B0" />
          <directionalLight position={[3, -5, 3]} intensity={0.4} color="#7FC4A4" />
          <Traveller onFeather={onFeather} />
          <RubberStamp />
          <Title key={lang} lang={lang} view={VIEW} pointer={pointer} />
        </Suspense>
      </Canvas>
    </div>
  );
}
