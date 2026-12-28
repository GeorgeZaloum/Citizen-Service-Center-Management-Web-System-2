import { Canvas, useFrame, useLoader } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useState } from "react";
import * as THREE from "three";

import { EMBLEM_PATH } from "@/components/eagle/emblem-path";
import { VelvetBackdrop } from "@/components/eagle/VelvetBackdrop";
import { flight, pose } from "./flight";

// The wall behind everything: green plaster (a CC0 scan), the sun coming through a Damascene lattice,
// and the eagle's own shadow on it. By night the same window lets in the moon, and a lamp warms the wall.
const fragment = /* glsl */ `
uniform sampler2D uWall, uNormal, uLattice, uShade;
uniform vec2 uSize, uMouse, uEagle;
uniform float uEagleW, uDay, uOpen, uTime, uSide;
varying vec2 vUv;
float gobo(vec2 q) {
  vec2 e = smoothstep(vec2(0.), vec2(.02), q) * smoothstep(vec2(0.), vec2(.02), 1. - q);
  return texture2D(uLattice, q).r * e.x * e.y;
}
void main() {
  vec2 p = vec2(vUv.x * uSize.x / uSize.y, vUv.y);
  float wide = uSize.x / uSize.y;
  vec3 tex = texture2D(uWall, p * 1.15).rgb;
  vec3 n = normalize(texture2D(uNormal, p * 1.15).rgb * 2. - 1.);
  n.xy *= 1.5; n = normalize(n);
  float grain = dot(tex, vec3(.333));
  float relief = dot(n, normalize(vec3(-.62 + uMouse.x * .1, .62, .62))) * 1.25;
  // The window's light creeps over the wall with the sun and leans a little with the pointer.
  vec2 drift = vec2(sin(uTime * .05) * .02 - uMouse.x * .012, cos(uTime * .043) * .012 - uMouse.y * .01);
  float small = wide < .9 ? 1. : 0.;
  vec2 q = vec2((p.x - mix(-.12, -.55, small)) / 1.72, (p.y + mix(.12, -.2, small)) / 1.12) + drift;
  if (uSide > 0.) q.x = 0.96 - (wide - p.x + .1) / 1.72 - drift.x;
  float soft = gobo(q) * .4 + (gobo(q + vec2(.004, .003)) + gobo(q - vec2(.004, .003)) + gobo(q + vec2(-.003, .005)) + gobo(q + vec2(.003, -.005))) * .15;
  float shutter = smoothstep(0., .5, uOpen * 1.6 - (1. - vUv.y) * .8 - abs(vUv.x - .4) * .3);
  float eyes = uSide > 0. ? smoothstep(.36, .7, vUv.x) : smoothstep(.66, .34, vUv.x); // the side with the text stays calm
  float beam = soft * shutter * mix(mix(.1, 1., eyes), .75, small);
  // The eagle hangs a hand's width from the wall: its shadow falls down and away from the window.
  vec2 s = (p - uEagle - vec2(.05 + uMouse.x * .012, -.06)) / uEagleW;
  float shade = texture2D(uShade, vec2(s.x + .5, s.y * 1.25 + .5)).r;
  shade *= step(abs(s.x), .5) * step(abs(s.y), .4);
  vec3 green = mix(vec3(.004, .036, .029), vec3(.016, .125, .094), uDay);
  vec3 sun = mix(vec3(.30, .47, .56) * .32, vec3(1.5, 1.2, .74), uDay);
  float lamp = exp(-dot((p - uEagle) * vec2(.9, 1.1), (p - uEagle) * vec2(.9, 1.1)) * 3.4);
  vec3 light = mix(vec3(.7, .85, .9), vec3(1.), uDay) * (.62 + .5 * relief) + sun * beam * relief * 2.1 + vec3(1.6, 1.05, .45) * lamp * mix(2.2, .45, uDay) * relief * uOpen;
  vec3 c = green * (0.35 + grain * 1.1) * light;
  c += sun * beam * .022 * uDay;
  c *= 1. - shade * mix(.72, .62, uDay);
  c *= mix(1., smoothstep(1.25, .2, length((vUv - .5) * vec2(1.1, 1.25))), .55);
  c *= .3 + .7 * smoothstep(0., .5, uOpen);
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
}`;

/** The emblem's silhouette, blurred: the shadow. */
function shade() {
  const c = document.createElement("canvas");
  c.width = 640;
  c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, 640, 512);
  g.filter = "blur(9px)";
  g.fillStyle = "#fff";
  g.translate(60, 90);
  g.scale(520 / 2166, 520 / 2166);
  g.fill(new Path2D(EMBLEM_PATH));
  return new THREE.CanvasTexture(c);
}

function Plane() {
  const [wall, normal, lattice] = useLoader(THREE.TextureLoader, [
    "/landing/tex/wall.jpg",
    "/landing/tex/wall-n.jpg",
    "/landing/tex/lattice.jpg",
  ]);
  const uniforms = useMemo(() => {
    for (const t of [wall, normal]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 4;
    }
    wall.colorSpace = THREE.SRGBColorSpace;
    return {
      uWall: { value: wall },
      uNormal: { value: normal },
      uLattice: { value: lattice },
      uShade: { value: shade() },
      uSize: { value: new THREE.Vector2(1, 1) },
      uMouse: { value: new THREE.Vector2() },
      uEagle: { value: new THREE.Vector2() },
      uEagleW: { value: 1 },
      uDay: { value: flight.day },
      uOpen: { value: 0 },
      uTime: { value: 0 },
      uSide: { value: 0 },
    };
  }, [wall, normal, lattice]);
  useFrame((s, d) => {
    const p = pose(),
      H = innerHeight;
    uniforms.uSize.value.set(innerWidth, H);
    uniforms.uEagle.value.set(p.x / H, 1 - p.y / H - (p.w / H) * 0.045);
    uniforms.uEagleW.value = (p.w / H) * (640 / 520);
    uniforms.uMouse.value.lerp(s.pointer, 0.05);
    uniforms.uDay.value = THREE.MathUtils.damp(uniforms.uDay.value, flight.day, 2.2, d);
    uniforms.uOpen.value = flight.open;
    uniforms.uTime.value = s.clock.elapsedTime;
    uniforms.uSide.value = document.documentElement.dir === "ltr" ? 1 : 0;
  });
  return (
    <mesh frustumCulled={false}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        uniforms={uniforms}
        depthTest={false}
        vertexShader="varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }"
        fragmentShader={fragment}
      />
    </mesh>
  );
}

const mouse = { x: 0, y: 0 };

/** Behind the opening: the project's own velvet. Behind the footer: the plaster wall and the lattice light. */
export function Wall({ mode }: { mode: string }) {
  const [on, setOn] = useState(true),
    [end, setEnd] = useState(false);
  useEffect(() => {
    const move = (e: PointerEvent) => {
      mouse.x = (e.clientX / innerWidth) * 2 - 1;
      mouse.y = 1 - (e.clientY / innerHeight) * 2;
    };
    addEventListener("pointermove", move, { passive: true });
    const f = () => {
      setEnd(scrollY > document.documentElement.scrollHeight / 2);
      setOn(
        scrollY < innerHeight * 1.1 || scrollY > document.documentElement.scrollHeight - innerHeight * 2.2,
      );
    };
    f();
    addEventListener("scroll", f, { passive: true });
    return () => {
      removeEventListener("scroll", f);
      removeEventListener("pointermove", move);
    };
  }, []);
  return (
    <div className="wall" aria-hidden="true">
      <Canvas
        frameloop={on ? "always" : "never"}
        dpr={1}
        flat
        camera={{ fov: 30, position: [0, 0, 15.5] }}
        eventSource={document.getElementById("root")!}
        eventPrefix="client"
        style={{ pointerEvents: "none" }}
      >
        <group visible={!end}>
          <VelvetBackdrop pointer={mouse} tone={mode === "dark" ? "dark" : "light"} />
        </group>
        <Suspense fallback={null}>
          <group visible={end}>
            <Plane />
          </group>
        </Suspense>
      </Canvas>
    </div>
  );
}
