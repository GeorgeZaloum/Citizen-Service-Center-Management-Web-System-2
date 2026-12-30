import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";

import { EMBLEM_PATH, EMBLEM_STARS, EMBLEM_VIEWBOX } from "./emblem-path";

// The emblem in 3D, built the way the user proposed: the traced silhouette of the official flat eagle
// doubled into two faces ("a sandwich") joined by a bevelled edge, like a struck medal: a slanted
// chamfer that catches the light, a short straight side in the middle, never a full round or a
// square cut. The bevel goes inwards, so the gaps between the feathers keep their width.
// The three stars are made separately and turn and glint one after the other.
// Alive: the whole body breathes, and the wings bend softly together as one piece (a slow beat, in
// the vertex shader, with the normals bent along so the light flows over the curve). A click on a
// star makes it leap and spin fast in a burst of gold sparks, and the eagle answers with one strong
// beat; a click on the eagle gives that beat alone.

export type EdgeStyle = "soft" | "medal" | "sharp";

// In the traced bitmap's pixels (the emblem is ~2168 wide); scaled down to world units below.
const EDGES: Record<EdgeStyle, { thickness: number; size: number; segments: number }> = {
  soft: { thickness: 22, size: 17, segments: 5 },
  medal: { thickness: 17, size: 13, segments: 3 },
  sharp: { thickness: 11, size: 9, segments: 1 },
};
const SIDE = 38; // the straight side between the two chamfers
const WORLD_WIDTH = 6.8;
const UNIT = WORLD_WIDTH / EMBLEM_VIEWBOX.width;

const GOLD = "#F0CF86";
const GOLD_COLOR = new THREE.Color(GOLD);
const EMERGE_FROM = new THREE.Color("#06140F");

function goldMaterial(roughness = 0.28, clearcoatRoughness = 0.18) {
  return new THREE.MeshPhysicalMaterial({
    color: GOLD,
    metalness: 1,
    roughness,
    clearcoat: 0.5,
    clearcoatRoughness,
    envMapIntensity: 1.45,
    emissive: new THREE.Color("#C8902A"),
    emissiveIntensity: 0,
  });
}

function extrudeOptions(edge: EdgeStyle): THREE.ExtrudeGeometryOptions {
  const { thickness, size, segments } = EDGES[edge];
  return {
    depth: SIDE,
    bevelEnabled: true,
    bevelThickness: thickness,
    bevelSize: size,
    bevelOffset: -size, // inwards: the outline of the emblem stays exactly where it was traced
    bevelSegments: segments,
    curveSegments: 8,
  };
}

/**
 * A gentle dome on the front face, done in the shader: the normals of the front lean outwards with the
 * distance from the centre, so the flat gold catches light as a gradient (struck metal), with none of
 * the seams a displaced mesh of long triangles would show. The bevels keep their own normals.
 */
// The beat of the wings: how far (world units, at the wing tips) they bend towards the viewer.
// Kept small: the shape must stay the emblem, never a rubber toy.
const WING_START = 0.55; // the body, between the shoulders, never bends
const WING_TIP = WORLD_WIDTH / 2;

/** What the page tells the eagle: the glow of each feather (1 … 14 governorates, 15 … 19 the tail), its speed… */
export interface EmblemLight {
  lit: Float32Array;
  dim: { value: number };
  stars: number;
  speed: number;
  at: string;
  playful: () => boolean;
}
const STILL: EmblemLight = {
  lit: new Float32Array(20),
  dim: { value: 0 },
  stars: 0,
  speed: 0,
  at: "",
  playful: () => true,
};

function withDome(material: THREE.MeshPhysicalMaterial, strength: number, flight: EmblemLight) {
  const flap = { value: 0 };
  material.userData.flap = flap;
  const feathers = new THREE.TextureLoader().load("/landing/tex/feathers.png");
  feathers.flipY = false;
  feathers.minFilter = feathers.magFilter = THREE.NearestFilter;
  feathers.generateMipmaps = false;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDome = { value: strength };
    shader.uniforms.uFlap = flap;
    shader.uniforms.uFeathers = { value: feathers };
    shader.uniforms.uLit = { value: flight.lit };
    shader.uniforms.uDim = flight.dim;
    // The wing's reach (0 at the shoulders, 1 at the tips) as a smooth curve of x.
    const reachGlsl = `
float wingReach(float x) {
  return smoothstep(${WING_START.toFixed(2)}, ${WING_TIP.toFixed(2)}, abs(x));
}
// How steeply the bend rises at x: the derivative of reach² (for the light on the curve).
float wingSlope(float x) {
  float t = clamp((abs(x) - ${WING_START.toFixed(2)}) / ${(WING_TIP - WING_START).toFixed(3)}, 0.0, 1.0);
  float reach = t * t * (3.0 - 2.0 * t);
  float dReach = 6.0 * t * (1.0 - t) / ${(WING_TIP - WING_START).toFixed(3)};
  return 2.0 * reach * dReach * sign(x);
}`;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vDome;
varying float vFront;
varying float vObjectX;
varying vec3 vXAxis;
varying vec2 vPlate;
uniform float uDome;
uniform float uFlap;
${reachGlsl}`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
float reach = wingReach(position.x);
transformed.z += uFlap * reach * reach;
transformed.y += uFlap * 0.35 * reach * reach;
vDome = normalMatrix * vec3(position.xy * uDome, 0.0);
vFront = step(0.92, abs(normal.z));
// Linear in the position, so it interpolates exactly across the long triangles of the face.
vObjectX = position.x;
vPlate = vec2(position.x / ${WORLD_WIDTH.toFixed(3)} + 0.5, 0.5 - position.y / ${(EMBLEM_VIEWBOX.height * UNIT).toFixed(4)});
vXAxis = normalMatrix * vec3(1.0, 0.0, 0.0);`,
      );
    // The light on the bend is worked out per pixel, not per vertex: the face is cut into long thin
    // triangles, and a per-vertex tilt showed as streaks along their edges.
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vDome;
varying float vFront;
varying float vObjectX;
varying vec3 vXAxis;
varying vec2 vPlate;
uniform float uFlap;
uniform sampler2D uFeathers;
uniform float uLit[20];
uniform float uDim;
${reachGlsl}`,
      )
      // A governorate's feather glows from within: nothing at its root, amber along the shaft, pale
      // gold at the tip. The map (id, distance from the root) was measured on the outline itself.
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
vec4 plume = texture2D(uFeathers, vPlate);
int plumeId = int(plume.r * 255.0 / 12.0 + 0.5);
float lit = plumeId > 0 ? uLit[plumeId] : 0.0;
float along = smoothstep(0.04, 1.0, plume.g);
diffuseColor.rgb *= mix(vec3(1.0), vec3(0.36, 0.31, 0.24), uDim * (1.0 - 0.45 * lit * along));
totalEmissiveRadiance += mix(vec3(0.6, 0.2, 0.01), vec3(1.0, 0.6, 0.13), along * along) * along * lit * 1.25;`,
      )
      // In the governorates section the other feathers step back, reflections included: on polished
      // gold the glow alone was lost among the highlights.
      .replace(
        "#include <opaque_fragment>",
        `outgoingLight *= 1.0 - 0.68 * smoothstep(0.6, 1.0, uDim) * smoothstep(0.0, 0.45, plume.g) * step(0.5, float(plumeId)) * (1.0 - min(lit, 1.0));
#include <opaque_fragment>`,
      )
      .replace(
        "#include <normal_fragment_begin>",
        `#include <normal_fragment_begin>
normal = normalize(normal + vDome * vFront - vXAxis * (uFlap * wingSlope(vObjectX) * vFront));`,
      );
  };
  material.customProgramCacheKey = () => `dome-flap-feathers-dim-${strength}`;
  return material;
}

function starShape(cx: number, cy: number, outer: number): THREE.Shape {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i += 1) {
    const radius = i % 2 === 0 ? outer : outer * 0.42;
    const angle = Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

/** Swaps the 2nd and 3rd corner of triangle `t` in every attribute (reverses its winding). */
function swapCorners(geometry: THREE.BufferGeometry, t: number) {
  for (const attribute of Object.values(geometry.attributes)) {
    const size = attribute.itemSize;
    const array = attribute.array as Float32Array;
    for (let k = 0; k < size; k += 1) {
      const a = (t + 1) * size + k;
      const b = (t + 2) * size + k;
      const keep = array[a];
      array[a] = array[b];
      array[b] = keep;
    }
    attribute.needsUpdate = true;
  }
}

/**
 * Makes every triangle face outwards. Two faults met here:
 * - the SVG grows downwards, so the eagle is mirrored vertically (scale y by −1), which turns the
 *   whole mesh inside out: it was being drawn from its back;
 * - the traced outline has thousands of points, and triangulating the flat faces leaves a few hundred
 *   needle-thin triangles wound the other way. Visible through the inside-out mesh, a row of them
 *   showed as a fine line on the left wing that no reload took away.
 * So: undo the mirror's flip for every triangle, then on the two flat faces turn any triangle that
 * still disagrees with its face (front faces +z, back faces −z).
 */
function repairWinding(geometry: THREE.BufferGeometry, mirrored: boolean) {
  const position = geometry.getAttribute("position");
  const triangles = position.count / 3;
  if (mirrored) for (let t = 0; t < triangles; t += 1) swapCorners(geometry, t * 3);
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < position.count; i += 1) {
    minZ = Math.min(minZ, position.getZ(i));
    maxZ = Math.max(maxZ, position.getZ(i));
  }
  const epsilon = (maxZ - minZ) * 1e-5;
  for (let t = 0; t < triangles; t += 1) {
    const i = t * 3;
    const z = position.getZ(i);
    if (Math.abs(position.getZ(i + 1) - z) > epsilon || Math.abs(position.getZ(i + 2) - z) > epsilon)
      continue;
    const facing = Math.abs(z - maxZ) <= epsilon ? 1 : Math.abs(z - minZ) <= epsilon ? -1 : 0;
    if (!facing) continue;
    const ax = position.getX(i);
    const ay = position.getY(i);
    const area =
      (position.getX(i + 1) - ax) * (position.getY(i + 2) - ay) -
      (position.getX(i + 2) - ax) * (position.getY(i + 1) - ay);
    if (Math.sign(area) !== facing) swapCorners(geometry, i);
  }
}

const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

interface EmblemModelProps {
  pointer: { x: number; y: number };
  edge?: EdgeStyle;
  reducedMotion?: boolean;
  /** 0 – 1: brightness of the stars, for a story that lights them. */
  starGlow?: number;
  /** Clicks make stars leap with sparks and the wings beat (the hero). */
  playful?: boolean;
  /** A pressed feather (0 – 18), or -1 for the body of the eagle. */
  onFeather?: (index: number) => void;
  /** The landing page lights single feathers and decides when the eagle answers clicks. */
  light?: EmblemLight;
}

// ------------------------------------------------------------------ sparks
const SPARKS = 160;
const HIDDEN_Z = 5000;

/** Gold sparks: a fixed pool of points; a burst wakes some of them with a speed and a life. */
function useSparks() {
  return useMemo(() => {
    // A spark that is not alive is put behind the camera, where it is clipped. (Parked far behind
    // the scene instead, the dead ones all met at the vanishing point: a small grey cloud in the
    // middle of the screen that followed the eagle's lean.)
    const positions = new Float32Array(SPARKS * 3)
      .fill(0)
      .map((_, index) => (index % 3 === 2 ? HIDDEN_Z : 0));
    const velocity = new Float32Array(SPARKS * 3);
    const life = new Float32Array(SPARKS);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color: "#FFE3A3",
      size: 0.09,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    let next = 0;
    const burst = (at: THREE.Vector3, count = 44) => {
      for (let n = 0; n < count; n += 1) {
        const i = next;
        next = (next + 1) % SPARKS;
        const angle = Math.random() * Math.PI * 2;
        const lift = Math.random() * Math.PI - Math.PI / 2;
        const speed = 1.4 + Math.random() * 2.6;
        positions.set([at.x, at.y, at.z + 0.1], i * 3);
        velocity.set(
          [
            Math.cos(angle) * Math.cos(lift) * speed,
            Math.sin(angle) * Math.cos(lift) * speed + 1.2,
            Math.sin(lift) * speed * 0.6,
          ],
          i * 3,
        );
        life[i] = 0.7 + Math.random() * 0.7;
      }
    };
    let alive = 0;
    const step = (delta: number) => {
      alive = 0;
      for (let i = 0; i < SPARKS; i += 1) {
        if (life[i] <= 0) {
          positions[i * 3 + 2] = HIDDEN_Z;
          continue;
        }
        alive += 1;
        life[i] -= delta;
        velocity[i * 3 + 1] -= 3.2 * delta; // gravity
        for (let k = 0; k < 3; k += 1) {
          velocity[i * 3 + k] *= 1 - 1.6 * delta; // air
          positions[i * 3 + k] += velocity[i * 3 + k] * delta;
        }
      }
      geometry.attributes.position.needsUpdate = true;
    };
    return { geometry, material, burst, step, alive: () => alive };
  }, []);
}

export function EmblemModel({
  pointer,
  edge = "medal",
  reducedMotion = false,
  starGlow = 0,
  playful = false,
  onFeather,
  light: flight = STILL,
}: EmblemModelProps) {
  const root = useRef<THREE.Group>(null);
  const sparks = useSparks();
  const sparkPoints = useRef<THREE.Points>(null);
  // Per star: a leap (height and its speed) and extra spin; for the eagle: one strong beat.
  const play = useRef({ stars: [0, 1, 2].map(() => ({ y: 0, vy: 0, spin: 0, angle: 0 })), beat: 0 });
  const eagle = useRef<THREE.Mesh>(null);
  const stars = useRef<(THREE.Mesh | null)[]>([]);
  const born = useRef<number | null>(null);

  const eagleGeometry = useMemo(() => {
    const shapes = SVGLoader.createShapes(
      new SVGLoader().parse(`<svg><path d="${EMBLEM_PATH}"/></svg>`).paths[0],
    );
    const geometry = new THREE.ExtrudeGeometry(shapes, extrudeOptions(edge));
    // SVG grows downwards: flip, then centre on the emblem's middle.
    geometry.scale(UNIT, -UNIT, UNIT);
    geometry.translate(-WORLD_WIDTH / 2, (EMBLEM_VIEWBOX.height * UNIT) / 2, 0);
    repairWinding(geometry, true);
    geometry.computeVertexNormals();
    return geometry;
  }, [edge]);

  const starGeometries = useMemo(
    () =>
      EMBLEM_STARS.map((star) => {
        const geometry = new THREE.ExtrudeGeometry(starShape(0, 0, star.r), {
          ...extrudeOptions(edge),
          depth: SIDE * 0.8,
        });
        geometry.scale(UNIT, UNIT, UNIT);
        geometry.center();
        repairWinding(geometry, false);
        geometry.computeVertexNormals();
        return {
          geometry,
          home: new THREE.Vector3(
            star.x * UNIT - WORLD_WIDTH / 2,
            -(star.y * UNIT) + (EMBLEM_VIEWBOX.height * UNIT) / 2,
            0.05,
          ),
        };
      }),
    [edge],
  );

  const materials = useMemo(() => {
    // The eagle is always opaque. It used to fade in through transparency, but a transparent mesh
    // does not sort its own triangles: for the first two seconds its back face and bevels showed
    // through the half-clear front as lines. Now it emerges from the dark instead (see useFrame).
    const eagle = withDome(goldMaterial(0.28), 0.09, flight);
    return { eagle, stars: [0, 1, 2].map(() => goldMaterial(0.16)) };
  }, [flight]);

  useEffect(
    () => () => {
      eagleGeometry.dispose();
      starGeometries.forEach((star) => star.geometry.dispose());
    },
    [eagleGeometry, starGeometries],
  );
  useEffect(
    () => () => {
      materials.eagle.dispose();
      materials.stars.forEach((material) => material.dispose());
    },
    [materials],
  );
  useEffect(
    () => () => {
      sparks.geometry.dispose();
      sparks.material.dispose();
    },
    [sparks],
  );

  // Which feather is under the pointer, read from the same map the shader uses.
  const plate = useRef<ImageData | null>(null);
  useEffect(() => {
    const image = new Image();
    image.onload = () => {
      const c = document.createElement("canvas");
      c.width = image.width;
      c.height = image.height;
      const g = c.getContext("2d", { willReadFrequently: true })!;
      g.drawImage(image, 0, 0);
      plate.current = g.getImageData(0, 0, c.width, c.height);
    };
    image.src = "/landing/tex/feathers.png";
  }, []);
  const pressFeather = (event: ThreeEvent<MouseEvent>, gap = false): boolean => {
    if (flight.at !== "wings" || !plate.current || !eagle.current || !onFeather) return false;
    const p = eagle.current.worldToLocal(event.point.clone());
    const x = Math.round((p.x / WORLD_WIDTH + 0.5) * plate.current.width);
    const y = Math.round((0.5 - p.y / (EMBLEM_VIEWBOX.height * UNIT)) * plate.current.height);
    const map = plate.current;
    const at = (px: number, py: number) =>
      px < 0 || py < 0 || px >= map.width || py >= map.height
        ? 0
        : Math.round((map.data[(py * map.width + px) * 4] ?? 0) / 12);
    let id = at(x, y);
    // Between two feathers: the nearest one, so a finger does not have to be exact.
    for (let away = 1; gap && !id && away <= map.width * 0.035; away += 1)
      for (let k = 0; !id && k < 24; k += 1)
        id = at(
          Math.round(x + Math.cos((k * Math.PI) / 12) * away),
          Math.round(y + Math.sin((k * Math.PI) / 12) * away),
        );
    if (id || !gap) onFeather(id - 1);
    return id > 0;
  };

  const pressStar = (index: number) => (event: ThreeEvent<MouseEvent>) => {
    if (!playful || reducedMotion || !flight.playful()) return;
    event.stopPropagation();
    const star = play.current.stars[index];
    star.vy = 5.5;
    star.spin = 26;
    play.current.beat = 1;
    const at = new THREE.Vector3();
    stars.current[index]?.getWorldPosition(at);
    root.current?.worldToLocal(at);
    sparks.burst(at);
  };
  const pressEagle = (event: ThreeEvent<MouseEvent>) => {
    if (flight.at === "wings") event.stopPropagation(); // not the gaps behind it as well
    if (pressFeather(event)) return;
    if (!playful || reducedMotion || !flight.playful()) return;
    event.stopPropagation();
    play.current.beat = 1;
    sparks.burst(root.current ? root.current.worldToLocal(event.point.clone()) : event.point, 18);
  };
  const hover = (on: boolean) => () => {
    if (playful && !reducedMotion && (!on || flight.playful()))
      document.body.style.cursor = on ? "pointer" : "";
  };

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    if (born.current === null) born.current = t;
    const age = reducedMotion ? 99 : t - born.current;

    // The emblem rises from the depth of the velvet, then breathes and leans towards the pointer.
    const rise = easeOutExpo(Math.min(age / 2.2, 1));
    const live = playful && !reducedMotion;
    // One breath every ~5 s: the body swells a little as the wings rise, all of it together.
    const breathing = reducedMotion ? 0 : Math.sin(t * 1.25);
    play.current.beat = Math.max(0, play.current.beat - delta * 0.9);
    const beat = Math.sin((1 - play.current.beat) * Math.PI * 2) * play.current.beat;
    if (eagle.current) {
      eagle.current.position.z = THREE.MathUtils.lerp(-6, 0, rise);
      const swell = live ? 1 + breathing * 0.012 : 1;
      eagle.current.scale.set(
        THREE.MathUtils.lerp(0.7, 1, rise) * swell,
        THREE.MathUtils.lerp(0.7, 1, rise) * (live ? 1 + breathing * 0.006 : 1),
        THREE.MathUtils.lerp(0.7, 1, rise),
      );
      // Emerging from the dark: colour, reflections and lacquer rise from the velvet's shade to gold.
      materials.eagle.color.lerpColors(EMERGE_FROM, GOLD_COLOR, rise);
      materials.eagle.envMapIntensity = 1.45 * rise;
      // The lacquer's shine is white whatever the colour: it rises with the rest.
      // Never exactly 0: crossing 0 switches the lacquer off in the shader and rebuilds it (a hitch).
      materials.eagle.clearcoat = Math.max(0.001, 0.5 * rise * rise * (1 - 0.8 * flight.dim.value));
      const flap = materials.eagle.userData.flap as { value: number } | undefined;
      if (flap) flap.value = live ? breathing * 0.14 + beat * 0.42 + Math.sin(t * 9) * 0.3 * flight.speed : 0;
    }
    if (root.current) {
      const float = reducedMotion ? 0 : Math.sin(t * 0.6) * 0.05 + (live ? breathing * 0.03 : 0);
      root.current.position.y = float;
      // A wider lean on the hero, so the turn towards the pointer is plain to see.
      const lean = live ? { y: 0.42, x: 0.26 } : { y: 0.16, x: 0.1 };
      root.current.rotation.y = THREE.MathUtils.damp(
        root.current.rotation.y,
        reducedMotion ? 0 : pointer.x * lean.y,
        3,
        delta,
      );
      root.current.rotation.x = THREE.MathUtils.damp(
        root.current.rotation.x,
        reducedMotion ? 0 : -pointer.y * lean.x,
        3,
        delta,
      );
      root.current.rotation.z = THREE.MathUtils.damp(
        root.current.rotation.z,
        reducedMotion ? 0 : -pointer.x * (live ? 0.05 : 0),
        3,
        delta,
      );
    }
    sparks.step(Math.min(delta, 0.05));
    if (sparkPoints.current) sparkPoints.current.visible = sparks.alive() > 0;

    // The stars fall into place one after the other, then turn and glint in turn.
    stars.current.forEach((mesh, index) => {
      if (!mesh) return;
      const home = starGeometries[index].home;
      const drop = easeOutExpo(Math.min(Math.max((age - 1.4 - index * 0.18) / 1.2, 0), 1));
      const leap = play.current.stars[index];
      // The leap: thrown up, pulled back by a spring, settling with a small bounce.
      leap.vy += (-leap.y * 60 - leap.vy * 6) * Math.min(delta, 0.05);
      leap.y += leap.vy * Math.min(delta, 0.05);
      leap.spin = Math.max(0, leap.spin - delta * 14);
      leap.angle += (0.7 + leap.spin) * delta;
      mesh.position.set(
        home.x,
        home.y + (1 - drop) * 3 + leap.y * 0.35,
        home.z + (1 - drop) * 2 + leap.y * 0.2,
      );
      mesh.scale.setScalar(Math.max(drop, 0.001) * (1 + Math.min(leap.spin, 26) * 0.012));
      mesh.rotation.y = reducedMotion ? 0 : leap.angle + index * 2.1;
      const glint = reducedMotion
        ? 0
        : Math.max(Math.max(0, Math.sin(t * 1.2 - index * 1.7)) ** 14 * 0.9, Math.min(1, leap.spin / 12));
      const material = materials.stars[index];
      material.emissiveIntensity = THREE.MathUtils.damp(
        material.emissiveIntensity,
        Math.max(glint, starGlow, flight.stars),
        6,
        delta,
      );
    });
  });

  return (
    <group ref={root}>
      <mesh
        ref={eagle}
        geometry={eagleGeometry}
        material={materials.eagle}
        onClick={pressEagle}
        onPointerOver={hover(true)}
        onPointerOut={hover(false)}
      />
      {onFeather && (
        <mesh visible={false} position-z={-0.2} onClick={(event) => pressFeather(event, true)}>
          <planeGeometry args={[WORLD_WIDTH, EMBLEM_VIEWBOX.height * UNIT]} />
        </mesh>
      )}
      {starGeometries.map((star, index) => (
        <mesh
          key={index}
          ref={(mesh) => {
            stars.current[index] = mesh;
          }}
          geometry={star.geometry}
          material={materials.stars[index]}
          onClick={pressStar(index)}
          onPointerOver={hover(true)}
          onPointerOut={hover(false)}
        />
      ))}
      <points ref={sparkPoints} geometry={sparks.geometry} material={sparks.material} frustumCulled={false} />
    </group>
  );
}
