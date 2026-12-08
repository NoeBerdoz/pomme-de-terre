import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { WorldContext } from '../../core/types';
import { chip } from '../../shared/props';
import { BAG_HEIGHT, FILL_Y, NITROGEN, chipPile, scanBag, specimenLook, specimenRandom } from '../forensic/specimen';
import { Molecules, gasSeeds } from './molecules';

/*
 * Step 12, beat s12-crash: a living drop test.
 *
 * Its own loop clock (started by `restart()` when the beat is reached) drops a bag every PERIOD on
 * each side, the right one half a period later. Each bag is lowered into view (eased), held still
 * just under the text so the room sees what it holds, then released. Left, a bag filled to 100 %: it hits, bursts, and
 * its broken chips fly onto a dune that keeps growing over the left bay until SLOTS pieces, then
 * holds (later bursts land and sink back into it). Right, the bag with its nitrogen cushion
 * bounces, wobbles, stays whole and slides out for the next one.
 *
 * Everything is a pure function of the loop clock: every bag, piece and slot comes from fixed
 * seeds, so the same second always looks the same. Every buffer is allocated once in build.
 */

const WARM = new THREE.Color('#ff9b6e');
const smooth = THREE.MathUtils.smoothstep;

// Layout, in the crash group's frame (world units at 16:9; the group scales down for narrower).
const FLOOR = -0.165;
const LEFT_X = -0.21;
const RIGHT_X = 0.21;
const BAG_S = 0.57;
const BAG_H = BAG_HEIGHT * BAG_S;
const SKY = 0.40;
const CEILING = 0.08;

// Loop timing, seconds of loop clock. A drop: lowered in from above the frame (DESCEND, easing
// out), held still (HOLD), released (DROP, free fall), then the landing.
const DESCEND = 1.0;
const HOLD = 0.7;
const DROP = 0.22;
const PRE = DESCEND + HOLD + DROP;
const PERIOD = 3.4;
const FIRST = PRE + 0.3;
const OFFSET = PERIOD / 2;
// Where a bag hangs before release: its centre at most here (under the text band), and between
// these heights above its landing spot (the left one lands higher as the pile grows).
const HOVER_TOP = -0.015;
const LIFT = { min: 0.025, max: 0.055 };

// Pile: PER_BAG pieces per burst, until SLOTS pieces lie on the dune.
const PER_BAG = 60;
const BAGS_TO_CAP = 38;
const SLOTS = PER_BAG * BAGS_TO_CAP;
const CRUMBS = 6000;
const G = 2.0;

// The dune: height above the floor at (x, z) for a peak height `peak` above the drop point.
const DUNE = { sx: 0.22, sz: 0.9, zf: -0.03, front: 0.03, sf: 3.0, soft: 0.03, peak: 0.13 };
const BAY = { x0: -0.55, x1: -0.03, z0: -0.11, z1: 0.075 };

function duneHeight(x: number, z: number, peak: number): number {
  const dx = Math.hypot(x - LEFT_X, DUNE.soft) - DUNE.soft;
  return Math.max(0, peak - DUNE.sx * dx - DUNE.sz * Math.max(0, z - DUNE.zf) - DUNE.sf * Math.max(0, z - DUNE.front));
}

const duneGlsl = /* glsl */ `
  uniform float uPeak;
  float duneHeight(vec2 p) {
    float dx = length(vec2(p.x - ${LEFT_X.toFixed(4)}, ${DUNE.soft.toFixed(4)})) - ${DUNE.soft.toFixed(4)};
    return max(0.0, uPeak - ${DUNE.sx.toFixed(4)} * dx - ${DUNE.sz.toFixed(4)} * max(0.0, p.y - (${DUNE.zf.toFixed(4)}))
      - ${DUNE.sf.toFixed(4)} * max(0.0, p.y - ${DUNE.front.toFixed(4)}));
  }
`;

/** Peak height of the dune once `fraction` of its volume has landed (table of the volume integral). */
function peakTable(): (fraction: number) => number {
  const steps = 256;
  const volume = new Float64Array(steps + 1);
  for (let s = 0; s <= steps; s++) {
    const peak = (s / steps) * DUNE.peak;
    let sum = 0;
    for (let i = 0; i < 96; i++) {
      for (let j = 0; j < 32; j++) {
        sum += duneHeight(BAY.x0 + (i + 0.5) / 96 * (BAY.x1 - BAY.x0), BAY.z0 + (j + 0.5) / 32 * (BAY.z1 - BAY.z0), peak);
      }
    }
    volume[s] = sum;
  }
  return (fraction) => {
    const goal = THREE.MathUtils.clamp(fraction, 0, 1) * volume[steps];
    let s = 1;
    while (s < steps && volume[s] < goal) s++;
    const f = (goal - volume[s - 1]) / Math.max(1e-12, volume[s] - volume[s - 1]);
    return ((s - 1 + THREE.MathUtils.clamp(f, 0, 1)) / steps) * DUNE.peak;
  };
}

/** Unit normal of the dune surface at (x, z). */
function duneNormal(x: number, z: number, peak: number, out: THREE.Vector3): THREE.Vector3 {
  const e = 0.002;
  return out.set(duneHeight(x - e, z, peak) - duneHeight(x + e, z, peak), 2 * e,
    duneHeight(x, z - e, peak) - duneHeight(x, z + e, peak)).normalize();
}

/**
 * A point on the dune of the given peak (rejection sampling). The camera sees the dune almost
 * level, so the slope facing it gets most of the pieces: the weight grows with the front slope.
 */
function sampleDune(random: () => number, peak: number, out: THREE.Vector3): THREE.Vector3 {
  const most = 1 + 1.3 * (DUNE.sz + DUNE.sf);
  for (let tries = 0; tries < 600; tries++) {
    const x = BAY.x0 + random() * (BAY.x1 - 0.012 - BAY.x0);
    const z = BAY.z0 + random() * (BAY.z1 - BAY.z0);
    const h = duneHeight(x, z, peak);
    const slope = (duneHeight(x, z - 0.002, peak) - duneHeight(x, z + 0.002, peak)) / 0.004;
    if ((h > 0.003 && random() * most < 1 + 1.3 * Math.max(0, slope)) || tries === 599) return out.set(x, FLOOR + h, z);
  }
  return out;
}

/** Integer hash to [0, 1): the per-burst randomness, free of state. */
function hash(a: number, b: number, c: number): number {
  let h = Math.imul(a + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul(c + 0x165667b1, 0x27d4eb2f);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

function plinth(tint: THREE.Color, width: number, ring: number): THREE.Group {
  const support = new THREE.Group();
  const depth = 0.19;
  const base = new THREE.Mesh(new RoundedBoxGeometry(width, 0.011, depth, 2, 0.006),
    new THREE.MeshStandardMaterial({ color: '#0c1928', metalness: 0.55, roughness: 0.34, envMapIntensity: 0.45 }));
  const front = new THREE.Mesh(new THREE.BoxGeometry(width - 0.02, 0.0011, 0.001),
    new THREE.MeshBasicMaterial({ color: tint.clone().multiplyScalar(0.36) }));
  front.position.set(0, -0.001, depth / 2 + 0.0005);
  const geo = new THREE.PlaneGeometry(width - 0.004, depth - 0.004).rotateX(-Math.PI / 2);
  const grid = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    depthWrite: false,
    transparent: true,
    uniforms: { uTint: { value: tint }, uSize: { value: new THREE.Vector2(width, depth) }, uRing: { value: ring } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTint;
      uniform vec2 uSize;
      uniform float uRing;
      varying vec2 vUv;
      void main() {
        vec2 m = (vUv - vec2(0.5 + uRing / uSize.x, 0.5)) * uSize;
        vec2 p = vUv * uSize / 0.0145;
        vec2 d = abs(fract(p + 0.5) - 0.5) / max(fwidth(p), vec2(0.001));
        float trace = 1.0 - smoothstep(0.1, 0.95, min(d.x, d.y));
        float well = exp(-length(m * vec2(7.5, 9.0)));
        float ring = 1.0 - smoothstep(0.0009, 0.0029, abs(length(m) - 0.051));
        gl_FragColor = vec4(uTint, well * (0.045 + 0.19 * trace + 0.22 * ring));
      }
    `,
  }));
  grid.position.y = 0.006;
  support.position.y = FLOOR - 0.006;
  support.add(base, grid, front);
  return support;
}

function pressureWave(tint: THREE.Color): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  // The ring's centre (uv 0.5, 0.18) sits at the mesh origin: put the origin on the impact point.
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(0.30, 0.17).translate(0, 0.17 * 0.32, 0), new THREE.ShaderMaterial({
    uniforms: { uTint: { value: tint }, uStroke: { value: 0 }, uFade: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTint;
      uniform float uStroke, uFade;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - vec2(0.5, 0.18)) * vec2(1.0, 0.55);
        float d = length(p) - uStroke;
        float g = exp(-abs(d) * 30.0) * 0.35 + exp(-abs(d) * 170.0) * 0.9;
        vec2 edge = abs(vUv - vec2(0.5)) * 2.0;
        float crop = 1.0 - smoothstep(0.62, 1.0, max(edge.x, edge.y));
        gl_FragColor = vec4(uTint * 1.8, g * crop * uFade * smoothstep(0.17, 0.21, vUv.y));
      }
    `,
  }));
  ring.renderOrder = 6;
  return ring;
}

function contactShadow(): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.11).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 0 } },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        gl_FragColor = vec4(0.0, 0.0, 0.0, exp(-dot(p, p) * 3.2) * uOpacity);
      }
    `,
  }));
  mesh.renderOrder = 2;
  return mesh;
}

// ------------------------------------------------------------------------------------- the pile

type PieceKind = { geometry: THREE.BufferGeometry; map: THREE.Texture | null; tris: number };

/** Instanced piece shapes from the real `chip_shards`: single shards and wedges of 3–4 shards. */
function pieceKinds(ctx: WorldContext): { singles: PieceKind[]; wedges: PieceKind[] } {
  const source = chip(ctx.assets, 'chip_shards');
  source.updateMatrixWorld(true);
  const shards: { geometry: THREE.BufferGeometry; map: THREE.Texture | null; tris: number; angle: number; area: number }[] = [];
  source.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    let geometry = (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(o.matrixWorld);
    if (geometry.index) geometry = geometry.toNonIndexed();
    for (const name of Object.keys(geometry.attributes)) {
      if (!['position', 'normal', 'uv'].includes(name)) geometry.deleteAttribute(name);
    }
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    const centre = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const material = (Array.isArray(o.material) ? o.material[0] : o.material) as THREE.MeshStandardMaterial;
    shards.push({
      geometry,
      map: material.map ?? null,
      tris: geometry.attributes.position.count / 3,
      angle: Math.atan2(centre.z, centre.x),
      area: size.x * size.z,
    });
  });
  const centred = (geometry: THREE.BufferGeometry) => {
    geometry.computeBoundingBox();
    const c = geometry.boundingBox!.getCenter(new THREE.Vector3());
    return geometry.translate(-c.x, -c.y, -c.z);
  };
  const singles = shards.filter((s) => s.tris <= 400).sort((a, b) => b.area - a.area).slice(0, 6)
    .map((s) => ({ geometry: centred(s.geometry.clone()), map: s.map, tris: s.tris }));

  const byAngle = [...shards].sort((a, b) => a.angle - b.angle);
  const wedges: PieceKind[] = [];
  let group: typeof shards = [];
  for (const shard of byAngle) {
    group.push(shard);
    const tris = group.reduce((n, s) => n + s.tris, 0);
    if (tris >= 650) {
      if (tris <= 1300) {
        wedges.push({ geometry: centred(mergeGeometries(group.map((s) => s.geometry))!), map: group[0].map, tris });
      }
      group = [];
    }
  }
  wedges.sort((a, b) => a.tris - b.tris);
  return { singles, wedges: wedges.slice(0, 4) };
}

function pieceMaterial(map: THREE.Texture | null): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: map },
      uHasMap: { value: map ? 1 : 0 },
      uPeak: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec2 vUv;
      varying float vTone, vShade;
      ${duneGlsl}
      void main() {
        vec4 p = instanceMatrix * vec4(position, 1.0);
        vNormal = normalize(mat3(instanceMatrix) * normal);
        vUv = uv;
        // Each piece has its own random scale, constant in flight: it doubles as its tone seed.
        vTone = fract(length(instanceMatrix[0].xyz) * 53.17);
        float below = ${FLOOR.toFixed(4)} + duneHeight(p.xz) - p.y;
        vShade = 1.0 - 0.7 * smoothstep(-0.002, 0.022, below);
        gl_Position = projectionMatrix * modelViewMatrix * p;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uHasMap;
      varying vec3 vNormal;
      varying vec2 vUv;
      varying float vTone, vShade;
      void main() {
        vec3 n = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
        float key = max(0.0, dot(n, normalize(vec3(-0.30, 0.82, 0.48))));
        float fill = max(0.0, dot(n, normalize(vec3(0.7, 0.2, 0.6))));
        float edge = pow(1.0 - abs(n.y), 3.0);
        vec3 tex = mix(vec3(0.93, 0.62, 0.25), texture2D(uMap, vUv).rgb, uHasMap);
        vec3 gold = tex * mix(vec3(1.05, 0.80, 0.55), vec3(1.25, 1.02, 0.74), vTone);
        vec3 col = gold * (0.20 + key * 1.10 + fill * 0.22) + vec3(1.0, 0.42, 0.16) * edge * 0.10;
        gl_FragColor = vec4(col * vShade, 1.0);
      }
    `,
  });
}

/** The pile's body under the pieces: the dune surface itself, crumb-textured, rising with uPeak. */
function duneBody(): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const geometry = new THREE.PlaneGeometry(BAY.x1 - BAY.x0, BAY.z1 - BAY.z0, 104, 40).rotateX(-Math.PI / 2);
  geometry.translate((BAY.x0 + BAY.x1) / 2, 0, (BAY.z0 + BAY.z1) / 2);
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: { uPeak: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vPos, vNormal;
      varying float vHeight;
      ${duneGlsl}
      void main() {
        vec3 p = position;
        float h = duneHeight(p.xz);
        float e = 0.002;
        vec3 n = normalize(vec3(duneHeight(p.xz - vec2(e, 0.0)) - duneHeight(p.xz + vec2(e, 0.0)), 2.0 * e,
          duneHeight(p.xz - vec2(0.0, e)) - duneHeight(p.xz + vec2(0.0, e))));
        float skirt = step(0.999, uv.x);
        p.y = ${FLOOR.toFixed(4)} - 0.006 + max(0.0, h - 0.013) * (1.0 - skirt);
        vPos = p;
        vHeight = h;
        vNormal = mix(n, vec3(1.0, 0.0, 0.0), skirt);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vPos, vNormal;
      varying float vHeight;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        vec3 n = normalize(vNormal);
        // Project the crumb texture on the plane the surface faces most (top or front).
        vec2 q = mix(vPos.xz, vPos.xy, smoothstep(0.35, 0.75, abs(n.z)));
        float crumbs = noise(q * 1500.0) * 0.5 + noise(q * 640.0) * 0.32 + noise(q * 210.0) * 0.18;
        float grain = smoothstep(0.52, 0.74, crumbs);
        float key = max(0.0, dot(n, normalize(vec3(-0.30, 0.82, 0.48))));
        vec3 dark = vec3(0.032, 0.012, 0.004);
        vec3 gold = vec3(0.52, 0.27, 0.075);
        vec3 col = mix(dark, gold, grain * (0.45 + 0.55 * noise(q * 3100.0)));
        col *= 0.38 + key * 0.80;
        col *= smoothstep(0.0, 0.012, vHeight) * 0.85 + 0.15;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

/** Crumbs strewn on the dune, revealed in fill order (aBirth) as uFill rises. */
function crumbField(peakFor: (f: number) => number): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const random = specimenRandom(5113);
  const position = new Float32Array(CRUMBS * 3);
  const detail = new Float32Array(CRUMBS * 3);
  const point = new THREE.Vector3();
  for (let i = 0; i < CRUMBS; i++) {
    const birth = (i + 1) / CRUMBS;
    sampleDune(random, peakFor(birth), point);
    position.set([point.x, point.y + 0.0012, point.z], i * 3);
    detail.set([birth, random(), random()], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('aDetail', new THREE.BufferAttribute(detail, 3));
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
    uniforms: { uFill: { value: 0 }, uHeight: { value: 900 } },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec3 aDetail;
      uniform float uFill, uHeight;
      varying vec2 vCrumb;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vCrumb = vec2(aDetail.z, smoothstep(aDetail.x - 0.006, aDetail.x, uFill));
        gl_Position = projectionMatrix * view;
        gl_PointSize = (0.9 + pow(aDetail.y, 2.0) * 3.4) * (uHeight / 900.0) * 0.78 / max(-view.z, 0.14);
        if (vCrumb.y <= 0.0) gl_PointSize = 0.0;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vCrumb;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float d = abs(q.x + q.y * (vCrumb.x - 0.5)) + abs(q.y) * 0.8;
        float shape = 1.0 - smoothstep(0.24, 0.48, d);
        vec3 color = mix(vec3(0.36, 0.13, 0.025), vec3(1.05, 0.64, 0.22), vCrumb.x);
        gl_FragColor = vec4(color, shape * vCrumb.y);
      }
    `,
  }));
  points.frustumCulled = false;
  points.renderOrder = 4;
  return points;
}

/** The dust of one burst: analytic flight from the burst origin, replayed by uClock. */
function powder(): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const random = specimenRandom(942);
  const positions = [], speeds = [], details = [];
  for (let i = 0; i < 1100; i++) {
    const angle = (random() * 0.96 + 0.02) * Math.PI;
    const speed = 0.08 + Math.pow(random(), 1.5) * 0.62;
    positions.push((random() - 0.5) * 0.11, (random() - 0.5) * 0.09, (random() - 0.5) * 0.05);
    speeds.push(Math.cos(angle) * speed * 0.75, Math.sin(angle) * speed * 0.62, (random() - 0.35) * speed * 0.6);
    details.push(random() * 0.10, random(), random());
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aSpeed', new THREE.Float32BufferAttribute(speeds, 3));
  geometry.setAttribute('aDetail', new THREE.Float32BufferAttribute(details, 3));
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uClock: { value: 9 },
      uHeight: { value: 900 },
      uOrigin: { value: new THREE.Vector3() },
      uFloor: { value: FLOOR },
      uLift: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec3 aSpeed, aDetail;
      uniform float uClock, uHeight, uFloor, uLift;
      uniform vec3 uOrigin;
      varying vec2 vParticle;
      void main() {
        float t = max(0.0, uClock - aDetail.x);
        float travel = (1.0 - exp(-t * 2.6)) / 2.6;
        vec3 p = uOrigin + position + aSpeed * vec3(1.0, uLift, 1.0) * travel;
        p.y = max(uFloor + 0.002, p.y - 0.13 * t * t);
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        vParticle = vec2(aDetail.z, smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.7, 1.9, t)));
        gl_Position = projectionMatrix * view;
        gl_PointSize = (0.7 + pow(aDetail.y, 3.0) * 4.6) * (uHeight / 900.0) * 0.72 / max(-view.z, 0.14);
        if (vParticle.y <= 0.0) gl_PointSize = 0.0;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vParticle;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float d = abs(q.x + q.y * (vParticle.x - 0.5)) + abs(q.y) * 0.78;
        float shape = 1.0 - smoothstep(0.19, 0.46, d);
        vec3 color = mix(vec3(0.62, 0.22, 0.037), vec3(1.65, 0.93, 0.32), vParticle.x);
        gl_FragColor = vec4(color, shape * vParticle.y * 0.9);
      }
    `,
  });
  const cloud = new THREE.Points(geometry, material);
  cloud.frustumCulled = false;
  cloud.renderOrder = 5;
  return cloud;
}

/**
 * The pieces of the pile: one InstancedMesh per shape. Slot s (in fill order) has its final pose
 * precomputed; the burst that spawns it flies it there. After the cap, a bank of PER_BAG extra
 * instances per burst lands on the full dune and sinks away before the next burst.
 */
class Pile extends THREE.Group {
  readonly peakFor = peakTable();
  readonly body = duneBody();
  readonly crumbs: ReturnType<typeof crumbField>;
  private meshes: THREE.InstancedMesh[] = [];
  private finals: Float32Array[] = [];
  private slotKind = new Uint8Array(SLOTS);
  private slotIndex = new Uint16Array(SLOTS);
  private slotScale = new Float32Array(SLOTS);
  private slotPos = new Float32Array(SLOTS * 3);
  private slotQuat = new Float32Array(SLOTS * 4);
  private bankKind = new Uint8Array(PER_BAG);
  private bankIndex = new Uint16Array(PER_BAG);
  private bankScale = new Float32Array(PER_BAG);
  private bankCount: number[] = [];
  private kindBefore: Uint16Array[] = [];
  /** First slot still showing above the dune body when burst `b` starts (b capped at BAGS_TO_CAP). */
  private firstVisible = new Int32Array(BAGS_TO_CAP + 1);
  private crumbPeak = new Float32Array(CRUMBS);
  // Each mesh draws a window of its slots (the buried ones are dropped), then the bank.
  private winStart: number[] = [];
  private winCount: number[] = [];
  private full: boolean[] = [];
  private shown = -2;
  private settled = -1;
  private lo: number[] = [];
  private hi: number[] = [];
  private ranges: { start: number; count: number }[] = [];

  // Scratch objects, reused every frame.
  private m = new THREE.Matrix4();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private qFinal = new THREE.Quaternion();
  private qSpin = new THREE.Quaternion();
  private axis = new THREE.Vector3();
  private euler = new THREE.Euler();
  private zero = new THREE.Matrix4().makeScale(0, 0, 0);

  constructor(ctx: WorldContext) {
    super();
    const { singles, wedges } = pieceKinds(ctx);
    const kinds = [...wedges, ...singles];
    const random = specimenRandom(2027);
    const point = new THREE.Vector3();
    const pickKind = () => (random() < 0.36 && wedges.length
      ? Math.floor(random() * wedges.length)
      : wedges.length + Math.floor(random() * singles.length));
    const scaleFor = (kind: number) => (kind < wedges.length ? 1.3 + random() * 0.3 : 1.45 + random() * 0.5);

    const slotsOfKind = new Array(kinds.length).fill(0);
    for (let s = 0; s < SLOTS; s++) {
      const kind = pickKind();
      this.slotKind[s] = kind;
      this.slotIndex[s] = slotsOfKind[kind]++;
      this.slotScale[s] = scaleFor(kind);
      const peak = this.peakFor((s + 1) / SLOTS);
      sampleDune(random, peak, point);
      duneNormal(point.x, point.z, peak, this.axis);
      point.addScaledVector(this.axis, -random() * 0.004);
      this.slotPos.set([point.x, point.y, point.z], s * 3);
      // Lying along the surface, tilted at random, at any heading.
      this.euler.set((random() - 0.5) * 1.1, random() * Math.PI * 2, (random() - 0.5) * 1.1);
      this.qSpin.setFromEuler(this.euler);
      this.q.setFromUnitVectors(this.v.set(0, 1, 0), this.axis).multiply(this.qSpin);
      this.slotQuat.set([this.q.x, this.q.y, this.q.z, this.q.w], s * 4);
    }
    this.bankCount = new Array(kinds.length).fill(0);
    for (let i = 0; i < PER_BAG; i++) {
      const kind = pickKind();
      this.bankKind[i] = kind;
      this.bankIndex[i] = this.bankCount[kind]++;
      this.bankScale[i] = scaleFor(kind);
    }
    this.kindBefore = kinds.map(() => new Uint16Array(SLOTS + 1));
    for (let s = 0; s < SLOTS; s++) {
      this.kindBefore.forEach((before, kind) => (before[s + 1] = before[s] + (this.slotKind[s] === kind ? 1 : 0)));
    }

    // A slot is buried for good once the dune has risen BURY above it: its piece is under the body.
    const BURY = 0.035;
    for (let b = 0, s = 0; b <= BAGS_TO_CAP; b++) {
      const limit = this.peakAfter(b) - BURY;
      while (s < SLOTS - 1 && this.peakFor((s + 1) / SLOTS) <= limit) s++;
      this.firstVisible[b] = s;
    }
    for (let i = 0; i < CRUMBS; i++) this.crumbPeak[i] = this.peakFor((i + 1) / CRUMBS);

    kinds.forEach((kind, k) => {
      let widest = 0;
      for (let b = 0; b <= BAGS_TO_CAP; b++) {
        const spawned = Math.min(SLOTS, (b + 1) * PER_BAG);
        widest = Math.max(widest, this.kindBefore[k][spawned] - this.kindBefore[k][this.firstVisible[b]]);
      }
      const mesh = new THREE.InstancedMesh(kind.geometry, pieceMaterial(kind.map), widest + this.bankCount[k]);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.meshes.push(mesh);
      this.finals.push(new Float32Array(slotsOfKind[k] * 16));
      this.add(mesh);
    });
    for (let s = 0; s < SLOTS; s++) {
      this.q.fromArray(this.slotQuat, s * 4);
      this.v.fromArray(this.slotPos, s * 3);
      this.s.setScalar(this.slotScale[s]);
      this.m.compose(this.v, this.q, this.s).toArray(this.finals[this.slotKind[s]], this.slotIndex[s] * 16);
    }
    this.winStart = this.meshes.map(() => 0);
    this.winCount = this.meshes.map(() => 0);
    this.full = this.meshes.map(() => false);
    this.lo = this.meshes.map(() => Infinity);
    this.hi = this.meshes.map(() => -Infinity);
    this.ranges = this.meshes.map(() => ({ start: 0, count: 0 }));

    this.crumbs = crumbField(this.peakFor);
    this.add(this.body, this.crumbs);
  }

  /** Peak of the dune once `bags` bursts have fully landed. */
  peakAfter(bags: number): number {
    return this.peakFor(Math.min(1, (bags * PER_BAG) / SLOTS));
  }

  /** Clear the pile (back to an empty tray). */
  empty(): void {
    this.shown = -2;
    this.layout(-1);
    this.setFill(0);
  }

  private setFill(fill: number): void {
    const peak = this.peakFor(fill);
    this.body.material.uniforms.uPeak.value = peak;
    this.crumbs.material.uniforms.uFill.value = fill;
    for (let k = 0; k < this.meshes.length; k++) {
      (this.meshes[k].material as THREE.ShaderMaterial).uniforms.uPeak.value = peak;
    }
  }

  /**
   * Lay out every mesh for burst `bag` at rest: its visible window of final poses, then the
   * bank hidden. Runs when a burst starts and when its flight ends (this also restores the
   * poses its flight wrote over). Older, buried pieces and crumbs are no longer drawn.
   */
  private layout(bag: number): void {
    const b = Math.min(Math.max(bag, 0), BAGS_TO_CAP);
    const spawned = bag < 0 ? 0 : Math.min(SLOTS, (bag + 1) * PER_BAG);
    const first = bag < 0 ? 0 : this.firstVisible[b];
    for (let k = 0; k < this.meshes.length; k++) {
      const mesh = this.meshes[k];
      const array = mesh.instanceMatrix.array as Float32Array;
      const start = this.kindBefore[k][first];
      const count = this.kindBefore[k][spawned] - start;
      array.set(this.finals[k].subarray(start * 16, (start + count) * 16), 0);
      for (let i = 0; i < this.bankCount[k]; i++) this.zero.toArray(array, (count + i) * 16);
      this.winStart[k] = start;
      this.winCount[k] = count;
      mesh.count = count + (bag >= BAGS_TO_CAP ? this.bankCount[k] : 0);
      mesh.instanceMatrix.updateRanges.length = 0;
      mesh.instanceMatrix.needsUpdate = true;
      this.full[k] = true;
    }
    const limit = bag < 0 ? 0 : this.peakAfter(b) - 0.02;
    let lo = 0, hi = CRUMBS;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.crumbPeak[mid] <= limit) lo = mid + 1;
      else hi = mid;
    }
    this.crumbs.geometry.setDrawRange(lo, CRUMBS - lo);
  }

  /** Grow this frame's single dirty range of a mesh (uploaded once, by `flush`). */
  private markRange(k: number, start: number, count: number): void {
    this.lo[k] = Math.min(this.lo[k], start);
    this.hi[k] = Math.max(this.hi[k], start + count);
  }

  private flush(): void {
    for (let k = 0; k < this.meshes.length; k++) {
      const attribute = this.meshes[k].instanceMatrix;
      if (this.hi[k] > this.lo[k] && !this.full[k]) {
        const range = this.ranges[k];
        range.start = this.lo[k] * 16;
        range.count = (this.hi[k] - this.lo[k]) * 16;
        attribute.updateRanges.length = 0;
        attribute.updateRanges.push(range);
        attribute.needsUpdate = true;
      }
      this.full[k] = false;
      this.lo[k] = Infinity;
      this.hi[k] = -Infinity;
    }
  }

  /**
   * Show the pile at `since` seconds after burst number `bag` (-1: none yet), burst from `origin`.
   */
  update(bag: number, since: number, origin: THREE.Vector3): void {
    if (bag !== this.shown) {
      this.shown = bag;
      this.settled = -1;
      this.layout(bag);
    }
    if (bag < 0) {
      this.setFill(0);
      this.flush();
      return;
    }
    const capped = bag >= BAGS_TO_CAP;
    const landed = Math.min(1, (Math.min(bag, BAGS_TO_CAP) + (capped ? 0 : smooth(since, 0.2, 1.0))) * PER_BAG / SLOTS);
    this.setFill(landed);

    const end = capped ? 2.3 : 1.7;
    if (since > end) {
      if (this.settled !== bag) this.layout(bag);
      this.settled = bag;
    } else {
      for (let i = 0; i < PER_BAG; i++) this.fly(bag, i, since, origin, capped);
    }
    this.flush();
  }

  private fly(bag: number, i: number, since: number, origin: THREE.Vector3, capped: boolean): void {
    const slot = bag * PER_BAG + i;
    const kind = capped ? this.bankKind[i] : this.slotKind[slot];
    const index = capped ? this.winCount[kind] + this.bankIndex[i] : this.slotIndex[slot] - this.winStart[kind];
    const scale = capped ? this.bankScale[i] : this.slotScale[slot];
    const mesh = this.meshes[kind];

    // Target pose: its slot, or a hashed spot on the full dune once capped.
    let tx: number, ty: number, tz: number;
    if (capped) {
      tx = BAY.x0 + 0.12 + hash(bag, i, 1) * (BAY.x1 - 0.012 - BAY.x0 - 0.12);
      tz = BAY.z0 + hash(bag, i, 2) * (0.05 - BAY.z0);
      ty = FLOOR + duneHeight(tx, tz, DUNE.peak) + 0.002;
      this.euler.set((hash(bag, i, 3) - 0.5) * 1.5, hash(bag, i, 4) * Math.PI * 2, (hash(bag, i, 5) - 0.5) * 1.5);
      this.qFinal.setFromEuler(this.euler);
    } else {
      tx = this.slotPos[slot * 3];
      ty = this.slotPos[slot * 3 + 1];
      tz = this.slotPos[slot * 3 + 2];
      this.qFinal.fromArray(this.slotQuat, slot * 4);
    }

    // Launch from inside the burst bag, on an arc whose apex stays under the text band.
    const delay = hash(bag, i, 6) * 0.07;
    const t = since - delay;
    if (t < 0) {
      mesh.setMatrixAt(index, this.zero);
      this.markRange(kind, index, 1);
      return;
    }
    const sx = origin.x + (hash(bag, i, 7) - 0.5) * 0.11;
    const sy = origin.y + (hash(bag, i, 8) - 0.5) * 0.07;
    const sz = origin.z + (hash(bag, i, 9) - 0.5) * 0.05;
    const apex = Math.min(CEILING, Math.max(sy, ty) + 0.015 + hash(bag, i, 10) * 0.09);
    const vy = Math.sqrt(2 * G * Math.max(0, apex - sy));
    const T = (vy + Math.sqrt(2 * G * Math.max(0, apex - ty))) / G;
    let x: number, y: number, z: number;
    if (t < T) {
      const k = t / T;
      x = sx + (tx - sx) * k;
      z = sz + (tz - sz) * k;
      y = sy + vy * t - 0.5 * G * t * t;
    } else {
      const after = t - T;
      x = tx;
      z = tz;
      y = ty + 0.010 * hash(bag, i, 11) * Math.max(0, Math.sin(Math.min(1, after / 0.2) * Math.PI)) * (1 - Math.min(1, after / 0.2));
    }
    let size = scale * (0.55 + 0.45 * smooth(t, 0, 0.08));
    if (capped) {
      const sink = smooth(t - T, 0.75, 1.2);
      size *= 1 - sink;
      y -= sink * 0.012;
    }
    this.axis.set(hash(bag, i, 12) - 0.5, hash(bag, i, 13) - 0.5, hash(bag, i, 14) - 0.5).normalize();
    const spin = (6 + hash(bag, i, 15) * 14) * Math.pow(Math.max(0, 1 - t / T), 1.6);
    this.qSpin.setFromAxisAngle(this.axis, spin);
    this.q.multiplyQuaternions(this.qFinal, this.qSpin);
    this.v.set(x, y, z);
    this.s.setScalar(Math.max(0, size));
    this.m.compose(this.v, this.q, this.s);
    mesh.setMatrixAt(index, this.m);
    this.markRange(kind, index, 1);
  }
}

// ------------------------------------------------------------------------------------ the test

// The cushioned bag's landing: a contact squash, a hop, a smaller hop.
const BOUNCE_G = 2.2;
const CONTACT = 0.085;
const HOP1 = { h: 0.032, d: 2 * Math.sqrt(2 * 0.032 / BOUNCE_G) };
const HOP2 = { h: 0.007, d: 2 * Math.sqrt(2 * 0.007 / BOUNCE_G) };

function hop(u: number, { h, d }: { h: number; d: number }): number {
  return u > 0 && u < d ? Math.sqrt(2 * BOUNCE_G * h) * u - 0.5 * BOUNCE_G * u * u : 0;
}

function pulse(u: number, amount: number): number {
  return u > 0 && u < CONTACT ? amount * Math.sin(Math.PI * u / CONTACT) : 0;
}

export class CrashTest extends THREE.Group {
  /** Camera shake of the latest hard landing, for the world to add to its camera. */
  readonly shake = new THREE.Vector3();
  private clock = 0;
  private running = false;
  private leftBag = new THREE.Group();
  private rightBag = new THREE.Group();
  private fullPile: THREE.Group;
  private gas = new Molecules(14, NITROGEN);
  private gasSeeds = gasSeeds(14, 42);
  private waves = [pressureWave(WARM), pressureWave(NITROGEN)];
  private shadows = [contactShadow(), contactShadow()];
  private pile: Pile;
  private dust = powder();
  private origin = new THREE.Vector3();
  private headspace = (() => {
    const x = 0.131, z = 0.055, top = BAG_HEIGHT / 2 * 0.86, bottom = FILL_Y * 0.86;
    const geometry = new THREE.BufferGeometry().setAttribute('position',
      new THREE.Float32BufferAttribute([
        x, bottom, z, x, top, z,
        x - 0.017, bottom, z, x, bottom, z,
        x - 0.017, top, z, x, top, z,
      ], 3));
    return new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({
      color: NITROGEN, transparent: true, opacity: 0.88, depthWrite: false,
    }));
  })();
  private fullLook = specimenLook();
  private softLook = specimenLook();
  private pane: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
  private paneRim: THREE.LineSegments<THREE.EdgesGeometry, THREE.LineBasicMaterial>;

  constructor(ctx: WorldContext, variants: Parameters<typeof chipPile>[0]) {
    super();
    const dryBag = scanBag(ctx.assets, this.fullLook, WARM, true);
    this.fullPile = chipPile(variants, this.fullLook, true, false);
    this.leftBag.add(dryBag, this.fullPile);
    const softBag = new THREE.Group();
    softBag.add(scanBag(ctx.assets, this.softLook, NITROGEN, true), this.gas);
    this.headspace.scale.setScalar(1 / 0.86);
    this.rightBag.add(softBag, chipPile(variants, this.softLook, false, false), this.headspace);
    this.rightBag.rotation.y = 0.13;
    this.pile = new Pile(ctx);

    const leftTray = plinth(WARM, 0.56, 0.0);
    leftTray.position.x = -0.27;
    (leftTray.children[1] as THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>).material.uniforms.uRing.value = LEFT_X + 0.27;
    const rightTray = plinth(NITROGEN, 0.62, 0.0);
    rightTray.position.x = 0.32;
    (rightTray.children[1] as THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>).material.uniforms.uRing.value = RIGHT_X - 0.32;

    // The glass partition that keeps the crumbs in the left bay.
    const pane = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.135, 0.19), new THREE.MeshBasicMaterial({
      color: '#7fc8e8', transparent: true, opacity: 0.05, depthWrite: false,
    }));
    pane.position.set(BAY.x1 + 0.005, FLOOR + 0.0675, (BAY.z0 + BAY.z1) / 2 + 0.008);
    const rim = new THREE.LineSegments(new THREE.EdgesGeometry(pane.geometry), new THREE.LineBasicMaterial({
      color: '#8fd3f0', transparent: true, opacity: 0.32, depthWrite: false,
    }));
    pane.add(rim);
    pane.renderOrder = 7;
    this.pane = pane;
    this.paneRim = rim;

    this.add(leftTray, rightTray, this.pile, pane, this.leftBag, this.rightBag, this.dust,
      ...this.waves, ...this.shadows);
    this.waves[0].position.z = 0.02;
    this.waves[1].position.set(RIGHT_X, FLOOR, 0.02);
    this.shadows[1].position.set(RIGHT_X, FLOOR + 0.001, 0);
  }

  /** Start the loop from its first bag (running) or clear it (stopped). */
  restart(running: boolean): void {
    this.clock = 0;
    this.running = running;
    this.pile.empty();
  }

  get isRunning(): boolean {
    return this.running;
  }

  tick(dt: number): void {
    if (this.running) this.clock += Math.min(dt, 0.1);
  }

  update(entry: number, time: number, aspect: number, height: number): void {
    this.visible = entry > 0.002;
    this.shake.set(0, 0, 0);
    if (!this.visible) return;
    const fit = Math.min(1, aspect / (16 / 9));
    this.scale.setScalar(fit);
    this.position.y = -(1 - entry) * 0.235;
    const settled = smooth(entry, 0.6, 1);
    this.pane.material.opacity = 0.05 * settled;
    this.paneRim.material.opacity = 0.32 * settled;
    this.dust.material.uniforms.uHeight.value = height;
    this.pile.crumbs.material.uniforms.uHeight.value = height;
    this.updateLeft();
    this.updateRight(entry, time);
  }

  private index = -1;
  private since = 0;

  /** The current cycle of a column whose first landing is at `first`, and the time since its landing. */
  private cycle(first: number): void {
    this.index = Math.floor((this.clock - first + PRE) / PERIOD);
    this.since = this.clock - (first + this.index * PERIOD);
    if (!this.running && this.clock === 0) this.index = -1;
  }

  /** Height of a bag `since` seconds from its impact (negative: before it), landing at `landY`. */
  private dropY(since: number, landY: number): number {
    const hover = landY + THREE.MathUtils.clamp(HOVER_TOP - landY, LIFT.min, LIFT.max);
    if (since < -(HOLD + DROP)) {
      const u = (since + PRE) / DESCEND;
      return SKY + (hover - SKY) * (1 - (1 - u) ** 3);
    }
    if (since < -DROP) return hover;
    const u = (since + DROP) / DROP;
    return hover + (landY - hover) * u * u;
  }

  /** 0 while the bag is lowered, 1 once it hangs still (for tumble and sway). */
  private hung(since: number): number {
    return smooth(since, -(HOLD + DROP) - 0.35, -(HOLD + DROP));
  }

  /** A small pendulum sway that dies out while the bag hangs. */
  private sway(since: number, seed: number): number {
    const t = since + HOLD + DROP + 0.35;
    return t > 0 ? 0.035 * (seed - 0.5) * Math.exp(-t * 3.2) * Math.sin(t * 9) : 0;
  }

  private updateLeft(): void {
    this.cycle(FIRST);
    const { index, since } = this;
    const bag = since >= 0 ? index : index - 1;
    const burstSince = since >= 0 ? since : since + PERIOD;

    // The burst that last happened (it may be over), and the bag of this cycle.
    const burstPeak = this.pile.peakAfter(Math.max(0, bag));
    this.origin.set(LEFT_X, FLOOR + burstPeak * 0.75 + BAG_H * 0.36, 0);
    this.pile.update(bag, burstSince, this.origin);

    const peak = this.pile.peakAfter(Math.max(0, index));
    const sink = peak * 0.25;
    const landY = FLOOR + peak - sink + BAG_H / 2;
    const live = index >= 0 && since < 0.62;
    this.leftBag.visible = live;
    const wave = this.waves[0].material.uniforms;
    wave.uFade.value = 0;
    this.shadows[0].material.uniforms.uOpacity.value = 0;
    this.dust.visible = bag >= 0 && burstSince < 2.0;
    this.dust.material.uniforms.uClock.value = burstSince;
    this.dust.material.uniforms.uOrigin.value.copy(this.origin);
    this.dust.material.uniforms.uFloor.value = FLOOR + burstPeak * 0.8;
    this.dust.material.uniforms.uLift.value = Math.min(1, (CEILING + 0.03 - this.origin.y) / 0.22);
    if (bag >= 0) {
      const hit = Math.max(0, burstSince);
      this.shake.set(Math.sin(hit * 71) * 0.0042, Math.sin(hit * 53 + 1) * 0.0055, 0).multiplyScalar(Math.exp(-hit * 11));
    }
    if (!live) return;

    const tilt = (hash(index, 0, 1) - 0.5) * 0.5;
    if (since < 0) {
      // Lowered with a slight tumble that settles, held (packed with chips, lit up a touch),
      // then released: stretched by speed only in the free fall.
      const y = this.dropY(since, landY);
      const hung = this.hung(since);
      const falling = smooth(since, -DROP, 0);
      this.leftBag.position.set(LEFT_X, y, 0);
      this.leftBag.rotation.set(0, -0.2, tilt * (1 - hung) + this.sway(since, hash(index, 0, 2)));
      this.leftBag.scale.set(BAG_S * (1 - 0.03 * falling), BAG_S * (1 + 0.05 * falling), BAG_S * (1 - 0.03 * falling));
      this.fullPile.visible = true;
      this.fullLook.light.value = 0.85 + 0.2 * hung * (1 - falling);
      this.shadows[0].position.set(LEFT_X, FLOOR + peak + 0.002, 0);
      this.shadows[0].material.uniforms.uOpacity.value = 0.55 * Math.exp(-(y - landY) * 14);
      return;
    }
    // Hard landing: no cushion, the bag flattens and bursts; the shell then crumples away.
    const crush = smooth(since, 0, 0.055);
    const gone = smooth(since, 0.16, 0.6);
    const squash = 1 - 0.5 * crush - 0.4 * gone;
    this.leftBag.position.set(LEFT_X + gone * 0.01, landY - BAG_H / 2 * (1 - squash) - gone * 0.03, 0);
    this.leftBag.rotation.set(0.1 * crush, -0.2 - 0.3 * gone, tilt * 0.15 - 0.14 * crush);
    const widen = 1 + 0.3 * crush;
    this.leftBag.scale.set(BAG_S * widen * (1 - gone), BAG_S * Math.max(0.01, squash), BAG_S * (1 + 0.2 * crush) * (1 - gone));
    this.fullPile.visible = since < 0.03;
    this.fullLook.light.value = 0.85 + 0.9 * Math.exp(-since * 16) - 0.4 * crush;
    wave.uStroke.value = 0.03 + Math.min(0.5, since * 1.9);
    wave.uFade.value = smooth(since, 0, 0.02) * (1 - smooth(since, 0.08, 0.42));
    this.waves[0].position.set(LEFT_X, landY - BAG_H / 2, 0.02);
    this.shadows[0].material.uniforms.uOpacity.value = 0.55 * (1 - gone);
  }

  private updateRight(entry: number, time: number): void {
    this.cycle(FIRST + OFFSET);
    const { index, since } = this;
    const live = index >= 0 && since < 1.44; // gone before the next one appears (PERIOD - PRE)
    this.rightBag.visible = live;
    this.headspace.visible = live;
    const wave = this.waves[1].material.uniforms;
    wave.uFade.value = 0;
    this.shadows[1].material.uniforms.uOpacity.value = 0;
    let agitation = 0;
    if (live) {
      const landY = FLOOR + BAG_H / 2;
      let y: number, squash = 0, x = RIGHT_X, roll = 0;
      if (since < 0) {
        y = this.dropY(since, landY);
        roll = (hash(index, 1, 1) - 0.5) * 0.4 * (1 - this.hung(since)) + this.sway(since, hash(index, 1, 2));
      } else {
        // The cushion takes the hit: compress, hop, hop, wobble and hold.
        const second = CONTACT + HOP1.d;
        const third = second + CONTACT * 0.8 + HOP2.d;
        y = landY + hop(since - CONTACT, HOP1) + hop(since - second - CONTACT * 0.8, HOP2);
        squash = pulse(since, 0.30) + pulse(since - second, 0.09);
        const settle = Math.max(0, since - third);
        squash += since > third ? 0.035 * Math.exp(-settle * 7) * Math.sin(settle * 30) : 0;
        roll = 0.05 * Math.exp(-since * 5) * Math.sin(since * 21);
        agitation = Math.exp(-since * 2.8) * smooth(since, 0, 0.04);
        const slide = smooth(since, 1.0, 1.42);
        x += slide * slide * 0.42;
        wave.uStroke.value = 0.03 + Math.min(0.5, since * 1.6);
        wave.uFade.value = smooth(since, 0, 0.02) * (1 - smooth(since, 0.08, 0.38)) * 0.8;
      }
      y -= BAG_H / 2 * squash;
      this.rightBag.position.set(x, y, 0);
      this.rightBag.rotation.z = roll;
      this.rightBag.scale.set(BAG_S * (1 + squash * 0.45), BAG_S * (1 - squash), BAG_S * (1 + squash * 0.3));
      const air = Math.max(0, y - BAG_H / 2 * (1 - squash) - FLOOR);
      this.shadows[1].position.x = x;
      this.shadows[1].material.uniforms.uOpacity.value = 0.6 * Math.exp(-air * 9);
    }
    this.headspace.material.opacity = smooth(entry, 0.54, 1) * (0.71 + agitation * 0.25);
    this.softLook.light.value = 0.94 + agitation * 0.45;
    this.gas.begin(0.79 + agitation * 0.9);
    for (const seed of this.gasSeeds) {
      const f = time * seed.rate * (1 + agitation * 3) + seed.phase;
      const jitter = 0.006 + agitation * 0.012;
      this.gas.addMolecule({
        x: seed.x + Math.sin(f) * jitter,
        y: FILL_Y + 0.026 + seed.y * 1.64 + Math.sin(f * 1.3) * (0.008 + agitation * 0.01),
        z: seed.z,
        yaw: f * 0.6,
        roll: f * 0.72,
        size: seed.size * 0.83,
      });
    }
    this.gas.end();
  }
}
