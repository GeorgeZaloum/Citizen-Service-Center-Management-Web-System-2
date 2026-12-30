import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";

import { splashOpen } from "@/app/splash";
import type { Language } from "@/i18n";
import { TITLE } from "./title-path";

// The title is cast in the eagle's own gold and lit by the same lamps. Its outline is the real script
// (Aref Ruqaa), cut like the eagle: a flat face with one sharp chamfer along the edge (a relief map
// measured on the outline keeps the cut even and its corners crisp). It is written from its first letter to
// its last, still glowing where the pen is.
export function Title({
  lang,
  view,
  pointer,
}: {
  lang: Language;
  view: number;
  pointer: { x: number; y: number };
}) {
  const group = useRef<THREE.Group>(null),
    ink = useRef(0),
    age = useRef(0);
  const { scene, gl } = useThree();
  const { geometry, material, uniforms, middle } = useMemo(() => {
    const { d, box } = TITLE[lang],
      [x0, y0, x1, y1] = box;
    const shapes = SVGLoader.createShapes(new SVGLoader().parse(`<svg><path d="${d}"/></svg>`).paths[0]);
    const geometry = new THREE.ExtrudeGeometry(shapes, {
      depth: 34,
      bevelEnabled: true,
      bevelThickness: 4,
      bevelSize: 3,
      bevelOffset: -3,
      bevelSegments: 1,
      curveSegments: 10,
    });
    const middle = [(x0 + x1) / 2000, (y0 + y1) / 2000];
    geometry.translate(-middle[0] * 1000, -middle[1] * 1000, 0);
    geometry.scale(0.001, 0.001, 0.001);
    const relief = new THREE.TextureLoader().load(`/landing/tex/title-${lang}.png`);
    relief.anisotropy = 4;
    const uniforms = {
      uRelief: { value: relief },
      uSize: { value: new THREE.Vector2((x1 - x0) / 1000, (y1 - y0) / 1000) },
      uInk: { value: 0 },
      uFade: { value: 1 },
      uSweep: { value: -1 },
      uHeat: { value: 1 },
      uRtl: { value: lang === "ar" ? 1 : 0 },
      uTop: { value: new THREE.Vector2() },
    };
    const material = new THREE.MeshPhysicalMaterial({
      color: "#F0CF86",
      metalness: 1,
      roughness: 0.28,
      clearcoat: 0.5,
      clearcoatRoughness: 0.18,
      envMapIntensity: 1.45,
      transparent: true,
    });
    material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uniforms);
      s.vertexShader = s.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nvarying vec2 vFace; varying float vFlat; varying vec3 vAx, vAy, vAz; uniform vec2 uSize;",
        )
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvFace = position.xy / uSize + .5; vFlat = step(.95, normal.z); vAx = normalMatrix * vec3(1.,0.,0.); vAy = normalMatrix * vec3(0.,1.,0.); vAz = normalMatrix * vec3(0.,0.,1.);",
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          "#include <common>",
          "#include <common>\nvarying vec2 vFace; varying float vFlat; varying vec3 vAx, vAy, vAz; uniform sampler2D uRelief; uniform float uInk, uFade, uSweep, uHeat, uRtl; uniform vec2 uTop;",
        )
        .replace(
          "#include <normal_fragment_begin>",
          `#include <normal_fragment_begin>
vec2 rel = texture2D(uRelief, vFace).rg * 2. - 1.;
if (vFlat > .5) normal = normalize(vAx * (rel.x + (vFace.x - .5) * .46) + vAy * (rel.y + (vFace.y - .5) * .3) + vAz * sqrt(max(.05, 1. - dot(rel, rel))));`,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
float pen = mix(vFace.x, 1. - vFace.x, uRtl) * .93 + (1. - vFace.y) * .07;
float wet = uInk * 1.02 - pen;
if (wet < 0.) discard;
totalEmissiveRadiance += (vec3(1.6, .8, .2) * exp(-wet * 60.) + vec3(.75, .24, .02) * exp(-wet * 9.)) * uHeat;
float shine = exp(-pow((vFace.x - vFace.y * .16 - uSweep) * 13., 2.));
totalEmissiveRadiance += vec3(1., .72, .3) * shine * (.22 + .5 * max(0., dot(rel, normalize(vec2(-.4, .9)))));
diffuseColor.a *= uFade * (1. - smoothstep(uTop.x, uTop.y, gl_FragCoord.y));`,
        );
    };
    material.customProgramCacheKey = () => "title";
    return { geometry, material, uniforms, middle };
  }, [lang]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
      uniforms.uRelief.value.dispose();
    },
    [geometry, material, uniforms],
  );
  useFrame((state, delta) => {
    const g = group.current,
      h1 = document.getElementById("hero-title"),
      base = h1?.querySelector(".base");
    if (!g || !h1 || !base) return;
    const H = innerHeight,
      away = scrollY / (H * 0.5);
    g.visible = away < 1 && Boolean(scene.environment);
    if (!g.visible) return;
    const d = Math.min(delta, 0.05);
    if (splashOpen()) age.current += d; // drawn behind the loading screen, written once it has left
    // The pen: a breath after the eagle has come out of the velvet, then in one go.
    if (age.current > 0.5 && ink.current < 1) {
      if (!ink.current) dispatchEvent(new Event("title")); // the words below wait for the pen
      ink.current = Math.min(1, ink.current + d / 1.9);
    }
    const t = ink.current;
    uniforms.uInk.value = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    h1.style.setProperty("--wet", uniforms.uInk.value.toFixed(3));
    uniforms.uHeat.value = THREE.MathUtils.damp(uniforms.uHeat.value, t < 1 ? 1 : 0, 1.6, d);
    uniforms.uSweep.value =
      ((state.clock.elapsedTime * 0.16) % 1.6) * (lang === "ar" ? -1 : 1) + (lang === "ar" ? 1.3 : -0.3);
    uniforms.uFade.value = 1 - away;
    const box = h1.getBoundingClientRect();
    h1.style.opacity = String(
      away <= 0 ? 1 : THREE.MathUtils.clamp((box.top + box.height / 2 - 80) / 90, 0, 1) * (1 - away),
    ); // the shadow leaves with the gold
    const px = gl.getPixelRatio(),
      size = parseFloat(getComputedStyle(h1).fontSize),
      at = base.getBoundingClientRect(),
      u = view / H;
    uniforms.uTop.value.set((H - 130) * px, (H - 62) * px).addScalar(away <= 0 ? 1e5 : 0); // under the header it is gone
    g.position.set(
      (box.left + middle[0] * size - innerWidth / 2) * u,
      -(at.bottom - middle[1] * size - H / 2) * u,
      0,
    );
    g.scale.setScalar(size * u);
    g.rotation.y = THREE.MathUtils.damp(g.rotation.y, pointer.x * 0.2, 3, d);
    g.rotation.x = THREE.MathUtils.damp(g.rotation.x, -pointer.y * 0.16, 3, d);
  });
  return (
    <group ref={group} visible={false}>
      <mesh geometry={geometry} material={material} renderOrder={2} />
    </group>
  );
}
