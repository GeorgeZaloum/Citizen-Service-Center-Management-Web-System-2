import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

import { palette } from "@/app/theme/tokens";

// The 3D scene of the landing hero: the center mark (green tile, Damascene star, gold core and
// the three stars of the independence flag) with the departments orbiting it. It follows the
// pointer anywhere on the page, and the gold light moves with the pointer over the metal.

const GREEN = palette.light.primary.main;
const GREEN_DARK = palette.light.primary.dark;
const GOLD = palette.dark.gold.main;
const CREAM = palette.light.background.default;

/** Pointer position over the window, from -1 to 1, shared by every animated part. */
const pointer = { x: 0, y: 0 };

function roundedRect(width: number, height: number, radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  const x = -width / 2;
  const y = -height / 2;
  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + radius);
  shape.lineTo(x + width, y + height - radius);
  shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  shape.lineTo(x + radius, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);
  return shape;
}

/** A square frame: the two of them, one turned 45°, draw the eight-pointed star. */
function squareFrame(outer: number, thickness: number): THREE.Shape {
  const shape = roundedRect(outer, outer, 0.06);
  const inner = outer - thickness * 2;
  shape.holes.push(roundedRect(inner, inner, 0.03) as unknown as THREE.Path);
  return shape;
}

function fivePointStar(outer: number, inner: number): THREE.Shape {
  const shape = new THREE.Shape();
  for (let index = 0; index < 10; index += 1) {
    const radius = index % 2 === 0 ? outer : inner;
    const angle = Math.PI / 2 + (index * Math.PI) / 5;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (index === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

function SceneEnvironment() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const generator = new THREE.PMREMGenerator(gl);
    const environment = generator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = environment;
    return () => {
      scene.environment = null;
      environment.dispose();
      generator.dispose();
    };
  }, [gl, scene]);
  return null;
}

function Emblem() {
  const group = useRef<THREE.Group>(null);
  const star = useRef<THREE.Group>(null);
  const core = useRef<THREE.Mesh>(null);
  const flagStars = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState(false);
  const spin = useRef(0);

  const geometries = useMemo(() => {
    const extrude = (shape: THREE.Shape, depth: number, bevel: number) =>
      new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: true,
        bevelThickness: bevel,
        bevelSize: bevel,
        bevelSegments: 4,
        curveSegments: 16,
      }).center();
    return {
      tile: extrude(roundedRect(3.2, 2.7, 0.55), 0.42, 0.08),
      frame: extrude(squareFrame(1.35, 0.13), 0.16, 0.03),
      flagStar: extrude(fivePointStar(0.26, 0.11), 0.08, 0.02),
    };
  }, []);

  useEffect(() => () => Object.values(geometries).forEach((geometry) => geometry.dispose()), [geometries]);

  useFrame((state, delta) => {
    const time = state.clock.elapsedTime;
    if (group.current) {
      const scale = THREE.MathUtils.damp(group.current.scale.x, hovered ? 1.08 : 1, 6, delta);
      group.current.scale.setScalar(scale);
      group.current.position.y = Math.sin(time * 0.8) * 0.08;
    }
    if (star.current) {
      spin.current = THREE.MathUtils.damp(spin.current, 0, 3, delta);
      star.current.rotation.z += delta * (0.25 + spin.current);
    }
    if (core.current) {
      const pulse = 1 + Math.sin(time * 2.2) * 0.08;
      core.current.scale.setScalar(pulse);
    }
    flagStars.current?.children.forEach((child, index) => {
      child.rotation.y = time * 1.2 + index * 1.4;
      child.position.y = 1.78 + Math.sin(time * 1.6 + index) * 0.06;
    });
  });

  const onPointerOver = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    setHovered(true);
    document.body.style.cursor = "pointer";
  };
  const onPointerOut = () => {
    setHovered(false);
    document.body.style.cursor = "";
  };
  useEffect(() => () => void (document.body.style.cursor = ""), []);

  return (
    <group
      ref={group}
      onPointerOver={onPointerOver}
      onPointerOut={onPointerOut}
      onClick={() => (spin.current = 9)}
    >
      <mesh geometry={geometries.tile} position={[0, -0.25, -0.2]}>
        <meshPhysicalMaterial
          color={GREEN}
          metalness={0.35}
          roughness={0.28}
          clearcoat={1}
          clearcoatRoughness={0.12}
        />
      </mesh>
      <group ref={star} position={[0, -0.25, 0.16]}>
        <mesh geometry={geometries.frame}>
          <meshStandardMaterial color={CREAM} metalness={0.6} roughness={0.22} />
        </mesh>
        <mesh geometry={geometries.frame} rotation={[0, 0, Math.PI / 4]}>
          <meshStandardMaterial color={CREAM} metalness={0.6} roughness={0.22} />
        </mesh>
      </group>
      <mesh ref={core} position={[0, -0.25, 0.3]}>
        <sphereGeometry args={[0.2, 48, 48]} />
        <meshStandardMaterial
          color={GOLD}
          emissive={GOLD}
          emissiveIntensity={0.9}
          metalness={1}
          roughness={0.15}
        />
      </mesh>
      <group ref={flagStars}>
        {[-0.95, 0, 0.95].map((x) => (
          <mesh key={x} geometry={geometries.flagStar} position={[x, 1.78, 0]} scale={x === 0 ? 1.25 : 1}>
            <meshStandardMaterial
              color={GOLD}
              metalness={1}
              roughness={0.2}
              emissive={GOLD}
              emissiveIntensity={0.15}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
}

function labelTexture(text: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 144;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "rgba(7, 63, 40, 0.78)";
  context.strokeStyle = GOLD;
  context.lineWidth = 4;
  context.beginPath();
  context.roundRect(8, 16, 496, 112, 56);
  context.fill();
  context.stroke();
  context.direction = "rtl";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = '700 52px Alexandria, "IBM Plex Sans Arabic", sans-serif';
  context.fillStyle = CREAM;
  context.fillText(text, 256, 76);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

interface OrbitProps {
  radius: number;
  tilt: [number, number, number];
  speed: number;
  offset: number;
  label: string;
}

/** A department: a gem on a thin ring, with its name always facing the camera. */
function Orbit({ radius, tilt, speed, offset, label }: OrbitProps) {
  const carrier = useRef<THREE.Group>(null);
  const gem = useRef<THREE.Mesh>(null);
  const [texture, setTexture] = useState<THREE.CanvasTexture | null>(null);

  useEffect(() => {
    let created: THREE.CanvasTexture | null = null;
    let cancelled = false;
    // Draw the Arabic name only once the web font is ready, otherwise the fallback font is baked in.
    void document.fonts.load("700 52px Alexandria").finally(() => {
      if (cancelled) return;
      created = labelTexture(label);
      setTexture(created);
    });
    return () => {
      cancelled = true;
      created?.dispose();
    };
  }, [label]);

  useFrame((state, delta) => {
    if (carrier.current) carrier.current.rotation.z = offset + state.clock.elapsedTime * speed;
    if (gem.current) {
      gem.current.rotation.x += delta * 0.9;
      gem.current.rotation.y += delta * 1.3;
    }
  });

  return (
    <group rotation={tilt}>
      <mesh>
        <torusGeometry args={[radius, 0.012, 8, 160]} />
        <meshBasicMaterial color={GOLD} transparent opacity={0.45} />
      </mesh>
      <group ref={carrier}>
        <group position={[radius, 0, 0]}>
          <mesh ref={gem}>
            <octahedronGeometry args={[0.2, 0]} />
            <meshStandardMaterial
              color={GOLD}
              metalness={1}
              roughness={0.1}
              emissive={GOLD}
              emissiveIntensity={0.25}
            />
          </mesh>
          <pointLight color={GOLD} intensity={2} distance={2.2} />
          {texture && (
            <sprite position={[0, 0.45, 0]} scale={[1.3, 0.37, 1]}>
              <spriteMaterial map={texture} transparent depthWrite={false} />
            </sprite>
          )}
        </group>
      </group>
    </group>
  );
}

function Dust({ count = 900 }: { count?: number }) {
  const points = useRef<THREE.Points>(null);
  const geometry = useMemo(() => {
    const positions = new Float32Array(count * 3);
    for (let index = 0; index < count; index += 1) {
      const radius = 4 + Math.random() * 9;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[index * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[index * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta) * 0.6;
      positions[index * 3 + 2] = radius * Math.cos(phi) - 4;
    }
    const buffer = new THREE.BufferGeometry();
    buffer.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return buffer;
  }, [count]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame((_, delta) => {
    if (!points.current) return;
    points.current.rotation.y += delta * 0.02;
    points.current.position.x = THREE.MathUtils.damp(points.current.position.x, -pointer.x * 0.6, 2, delta);
    points.current.position.y = THREE.MathUtils.damp(points.current.position.y, pointer.y * 0.4, 2, delta);
  });

  return (
    <points ref={points} geometry={geometry}>
      <pointsMaterial
        color={GOLD}
        size={0.045}
        sizeAttenuation
        transparent
        opacity={0.75}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

function Rig({ labels }: { labels: string[] }) {
  const rig = useRef<THREE.Group>(null);
  const light = useRef<THREE.PointLight>(null);
  const { size, viewport } = useThree();
  const wide = size.width >= 900;
  // Wide screens: the left half (the text is on the right in RTL). Narrow: the band above the text.
  const x = wide ? -viewport.width * 0.25 : 0;
  const scale = wide
    ? Math.min(0.8, viewport.height / 8.5, viewport.width / 11)
    : Math.min(0.55, viewport.width / 10.5);

  useFrame((_, delta) => {
    if (rig.current) {
      rig.current.rotation.y = THREE.MathUtils.damp(rig.current.rotation.y, pointer.x * 0.45, 3, delta);
      rig.current.rotation.x = THREE.MathUtils.damp(rig.current.rotation.x, pointer.y * 0.3, 3, delta);
    }
    if (light.current) {
      light.current.position.x = THREE.MathUtils.damp(light.current.position.x, x + pointer.x * 5, 4, delta);
      light.current.position.y = THREE.MathUtils.damp(light.current.position.y, -pointer.y * 3.5, 4, delta);
    }
  });

  return (
    <>
      <pointLight ref={light} color={GOLD} intensity={60} distance={14} position={[x, 0, 4]} />
      <group position={[x, wide ? 0 : 0.2, 0]} scale={scale}>
        <group ref={rig}>
          <Emblem />
          {labels.map((label, index) => (
            <Orbit
              key={label}
              label={label}
              radius={2.6 + index * 0.38}
              tilt={[1.15 + index * 0.18, -0.35 + index * 0.4, 0]}
              speed={0.32 - index * 0.06}
              offset={(index * Math.PI * 2) / labels.length}
            />
          ))}
        </group>
      </group>
    </>
  );
}

/** Rendered only while the hero is on screen, and once (no animation) with reduced motion. */
export default function HeroScene({ labels, reducedMotion }: { labels: string[]; reducedMotion: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
      pointer.y = (event.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", onMove);
    const element = host.current;
    const observer = element
      ? new IntersectionObserver(([entry]) => setVisible(!!entry?.isIntersecting))
      : null;
    if (element) observer?.observe(element);
    return () => {
      window.removeEventListener("pointermove", onMove);
      observer?.disconnect();
    };
  }, []);

  return (
    <div ref={host} style={{ position: "absolute", inset: 0 }}>
      <Canvas
        dpr={[1, 2]}
        camera={{ position: [0, 0, 9], fov: 40 }}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        frameloop={reducedMotion ? "demand" : visible ? "always" : "never"}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.1;
        }}
      >
        <SceneEnvironment />
        <ambientLight intensity={0.35} />
        <directionalLight position={[4, 6, 8]} intensity={1.6} color={CREAM} />
        <directionalLight position={[-6, -2, -4]} intensity={0.8} color={GREEN_DARK} />
        <Rig labels={labels} />
        <Dust />
      </Canvas>
    </div>
  );
}
