import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

import { identity } from "@/app/theme/tokens";

const PALETTES = { dark: identity.velvet, light: identity.velvetLight } as const;

// Deep green velvet behind the emblem: slow folds from layered noise, lit by a soft light that
// follows the pointer, with the bright sheen velvet has on the ridges of its folds.

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform vec2 uPointer;
  uniform vec2 uAspect;
  uniform vec3 uDeep;
  uniform vec3 uBase;
  uniform vec3 uSheen;
  uniform float uMotion;
  uniform float uEdge;
  uniform sampler2D uNap;
  uniform float uHand;
  varying vec2 vUv;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float folds(vec2 p) {
    float t = uTime * 0.09 * uMotion;
    // Long diagonal folds, then smaller wrinkles on them.
    float h = 0.0;
    // The folds also travel slowly across the cloth, so the velvet visibly ripples.
    h += 0.55 * sin(p.x * 1.6 + p.y * 0.9 + t * 2.2 + noise(p * 0.7 + t) * 2.4);
    h += 0.25 * sin(p.x * 3.1 - p.y * 1.7 - t * 3.0 + noise(p * 1.3 - t) * 3.0);
    h += 0.12 * noise(p * 4.0 + t * 2.0);
    return h;
  }

  void main() {
    vec2 p = (vUv - 0.5) * uAspect * 2.4;
    float e = 0.01;
    float h = folds(p);
    vec3 n = normalize(vec3(folds(p - vec2(e, 0.0)) - folds(p + vec2(e, 0.0)), folds(p - vec2(0.0, e)) - folds(p + vec2(0.0, e)), 0.012));
    // Where a hand passed, the pile lies down along the stroke and catches the light from there.
    vec4 nap = texture2D(uNap, vUv);
    n = normalize(n + vec3(nap.xy * 1.1, 0.0));
    vec3 light = normalize(vec3(uPointer * 1.2, 1.0));
    float diffuse = clamp(dot(n, light), 0.0, 1.0);
    // Velvet: the grazing ridges catch the light.
    float rim = pow(1.0 - clamp(n.z, 0.0, 1.0), 2.2);
    vec3 color = mix(uDeep, uBase, pow(diffuse, 1.6) * 0.9 + h * 0.06);
    color += uSheen * rim * (0.7 + 1.2 * diffuse);
    float lay = dot(nap.xy, normalize(vec2(-0.5, 0.86)));
    color += uSheen * (max(lay, 0.0) + nap.z * 0.1) * uHand - color * max(-lay, 0.0) * 0.5;
    // Vignette, darker at the edges so the gold stands out.
    float vignette = 1.0 - smoothstep(0.15, 0.85, length((vUv - 0.5) * vec2(1.25, 1.0)));
    color *= mix(uEdge, 1.0, vignette);
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

const DEPTH = -6;

/** The pile of the velvet: a small grid that remembers which way it was last stroked, and slowly rises again. */
function makeNap() {
  const W = 128,
    H = 72,
    data = new Float32Array(W * H * 4),
    half = new Uint16Array(W * H * 4);
  const texture = new THREE.DataTexture(half, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  let x = 0,
    y = 0,
    awake = 0;
  const step = (p: { x: number; y: number }, delta: number, aspect: number) => {
    const d = Math.min(delta, 0.05),
      nx = (p.x + 1) / 2,
      ny = (p.y + 1) / 2,
      dx = (nx - x) * aspect,
      dy = ny - y,
      far = Math.hypot(dx, dy);
    if (far > 0.002) awake = 6;
    if ((awake -= d) <= 0) {
      x = nx;
      y = ny;
      return;
    }
    const keep = Math.exp(-d * 0.75);
    for (let i = 0; i < data.length; i += 1) data[i] *= keep;
    if (far > 0.002 && far < 0.6) {
      const n = Math.ceil(far / 0.018),
        R = 0.075,
        press = Math.min(1, far / Math.max(d, 0.008) / 1.1);
      for (let k = 1; k <= n; k += 1) {
        const cx = x + ((nx - x) * k) / n,
          cy = y + ((ny - y) * k) / n;
        for (let j = Math.max(0, Math.floor((cy - R) * H)); j < Math.min(H, (cy + R) * H); j += 1)
          for (
            let i = Math.max(0, Math.floor((cx - R / aspect) * W));
            i < Math.min(W, (cx + R / aspect) * W);
            i += 1
          ) {
            const r = Math.hypot(((i + 0.5) / W - cx) * aspect, (j + 0.5) / H - cy) / R;
            if (r >= 1) continue;
            const a = (1 - r * r) ** 2 * 0.3 * press,
              o = (j * W + i) * 4;
            data[o] += (dx / far - data[o]) * a;
            data[o + 1] += (dy / far - data[o + 1]) * a;
            data[o + 2] += (1 - data[o + 2]) * a;
          }
      }
    }
    x = nx;
    y = ny;
    for (let i = 0; i < data.length; i += 1) half[i] = THREE.DataUtils.toHalfFloat(data[i]);
    texture.needsUpdate = true;
  };
  return { texture, step };
}

export function VelvetBackdrop({
  pointer,
  motion = 1,
  tone = "dark",
}: {
  pointer: { x: number; y: number };
  motion?: number;
  /** Deep green at night, pale sage in daylight (the public site's light mode). */
  tone?: "dark" | "light";
}) {
  const material = useRef<THREE.ShaderMaterial>(null);
  const { viewport, camera } = useThree();
  // Exactly the visible area at the backdrop's depth, so the folds and the vignette fit the screen.
  const area = viewport.getCurrentViewport(camera, new THREE.Vector3(0, 0, DEPTH));
  const nap = useMemo(makeNap, []);
  useEffect(() => () => nap.texture.dispose(), [nap]);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPointer: { value: new THREE.Vector2() },
      uAspect: { value: new THREE.Vector2(1, 1) },
      uDeep: { value: new THREE.Color(PALETTES[tone].deep) },
      uBase: { value: new THREE.Color(PALETTES[tone].raised) },
      uSheen: { value: new THREE.Color(PALETTES[tone].sheen) },
      uMotion: { value: motion },
      // How dark the edges get: a deep vignette at night, only a soft one in daylight.
      uNap: { value: nap.texture },
      uHand: { value: tone === "light" ? 0.4 : 1.15 },
      uEdge: { value: tone === "light" ? 0.78 : 0.22 },
    }),
    [motion, tone, nap],
  );

  useFrame((state, delta) => {
    if (!material.current) return;
    const u = material.current.uniforms;
    nap.step(pointer, delta, area.width / area.height);
    u.uTime.value = state.clock.elapsedTime;
    (u.uPointer.value as THREE.Vector2).lerp(new THREE.Vector2(pointer.x, pointer.y), 0.08);
    (u.uAspect.value as THREE.Vector2).set(area.width / area.height, 1);
  });

  // Far behind the emblem and larger than the view at that depth. A new material per tone: the
  // shader reads its colours once, so switching the mode builds it again.
  return (
    <mesh position={[0, 0, DEPTH]} scale={[area.width * 1.02, area.height * 1.02, 1]}>
      <planeGeometry args={[1, 1]} />
      <shaderMaterial
        key={tone}
        ref={material}
        uniforms={uniforms}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        depthWrite={false}
      />
    </mesh>
  );
}
