import * as THREE from 'three';
import type { AssetLibrary } from '../../core/assets';
import { bag } from '../../shared/props';
import { NITROGEN, preparePackedChips, specimenRandom } from '../forensic/specimen';
import { Molecules } from '../lab/molecules';

/**
 * Steps 14.1–14.2, seen from above (orchestration/review-3/decisions.md, « Act V »). Bag units
 * (metres of the real bag, ~0.22 × 0.32), +Y up, the open mouth at the top.
 *
 * - 14.1: an open Zweifel bag, cold lab light, golden chips a bit more than half way, a blue
 *   nitrogen haze breathing in the upper half.
 * - 14.2: chips fall one by one from the top of the frame, then faster and faster; the light warms,
 *   the nitrogen escapes through the mouth, the later chips carry words (Cours, Travail…), until the
 *   bag is full to the brim and taut.
 * - 14.3: a front sweeping down from the top hands the bag over to the life bag (`cut`).
 *
 * Every chip's fall is a pure function of `state.clock` (seconds into 14.2), so any seek is exact.
 */

const smooth = THREE.MathUtils.smoothstep;
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;

/** The mouth opens wider than the real pouch (0.084 deep), so the inside reads from above. */
export const OPEN_DEPTH = 1.6;
const RIM = 0.150;
/** Top of the resting pile in 14.1 (a bit more than half: the step-12 bag). */
const BASE = 0.010;
/** Where a chip's centre may sit: the pouch's inside, less a chip's radius. */
const INNER_X = 0.074;
const INNER_Z = 0.040;
/** The pouch's inside walls. */
const WALL_X = 0.088;
const WALL_Z = 0.035 * OPEN_DEPTH;
/** Seconds into 14.2 when the pile reaches the rim (the overlay's title swap is timed on it). */
export const FULL_AT = 6.9;
const WORDS = ['Cours', 'Travail', 'Projets', 'Délais', 'Mails', 'Ménage'];
const FIRST_WORD = 7;

interface Drop {
  mesh: THREE.InstancedMesh;
  index: number;
  /** Seconds into 14.2 when it starts to fall, and how long it falls. */
  start: number;
  fall: number;
  from: THREE.Vector3;
  rest: THREE.Vector3;
  quat: THREE.Quaternion;
  spinAxis: THREE.Vector3;
  spin: number;
  scale: number;
}

function wordAtlas(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128 * WORDS.length;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 86px "Inter Tight Variable", "Inter Tight", sans-serif';
  WORDS.forEach((w, i) => ctx.fillText(w, 256, 128 * i + 68, 470));
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  tex.flipY = false;
  return tex;
}

function chipMaterial(map: THREE.Texture, look: OpenBagLook, words: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uChipMap: { value: map },
      uWords: { value: words },
      uWarm: look.warm,
      uCut: look.cut,
      uLight: look.light,
    },
    vertexShader: /* glsl */ `
      attribute float aWord;
      varying vec3 vNormal, vLocal;
      varying vec2 vUv;
      varying float vWord, vWorldY;
      void main() {
        vNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        vUv = uv;
        vLocal = position;
        vWord = aWord;
        vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vWorldY = world.y;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uChipMap, uWords;
      uniform float uWarm, uCut, uLight;
      varying vec3 vNormal, vLocal;
      varying vec2 vUv;
      varying float vWord, vWorldY;
      void main() {
        if (vWorldY > uCut) discard;
        vec3 n = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
        float lit = 0.22 + 0.78 * max(0.0, dot(n, normalize(vec3(-0.35, 0.85, 0.40))));
        vec3 tex = texture2D(uChipMap, vUv).rgb;
        vec3 gold = mix(vec3(0.95, 0.5, 0.09), tex * vec3(1.0, 0.74, 0.4), 0.3) * (0.22 + lit * 0.82);
        gold *= 0.8 + 0.45 * tex.r * tex.r;
        // Cold lab light first, then the amber of a full life.
        float rim = pow(1.0 - abs(n.y), 2.0);
        vec3 cold = gold * vec3(0.95, 0.93, 0.98) * 1.08 + vec3(0.10, 0.32, 0.45) * rim * 0.5;
        vec3 warm = gold * vec3(1.18, 0.95, 0.70) * 1.1;
        vec3 col = mix(cold, warm, uWarm);
        if (vWord >= 0.0 && gl_FrontFacing) {
          // A word printed on the chip like paprika dust, read from above (local XZ plane).
          vec2 w = vec2(vLocal.x / 0.05 + 0.5, vLocal.z / 0.0125 + 0.5);
          if (w.x > 0.0 && w.x < 1.0 && w.y > 0.0 && w.y < 1.0) {
            float ink = texture2D(uWords, vec2(w.x, (vWord + 0.06 + w.y * 0.88) / ${WORDS.length.toFixed(1)})).a;
            col = mix(col, vec3(0.30, 0.075, 0.03), ink * 0.86);
          }
        }
        gl_FragColor = vec4(col * uLight, 1.0);
      }
    `,
  });
}

interface OpenBagLook {
  warm: { value: number };
  cut: { value: number };
  light: { value: number };
  /** World Y of the mouth. */
  top: { value: number };
}

/** Inside the pouch: crumpled foil, darker deeper in, a cold sheen along the creases. */
const FOIL = /* glsl */ `
  vec3 fw = vOpenWorld * 1.6;
  vec3 warp = fw + 0.35 * sin(fw.zxy * 3.7 + sin(fw.yzx * 2.3));
  float crease = sin(warp.x * 9.0 + warp.y * 4.0) * sin(warp.y * 11.0 - warp.z * 7.0) * sin(warp.z * 8.0 + warp.x * 5.0);
  float folds = 0.82 + 0.3 * crease + 0.08 * sin(warp.y * 41.0 + warp.x * 23.0);
  float depth = exp(-max(uTop - vOpenWorld.y, 0.0) * 1.1);
  gl_FragColor.rgb *= folds * mix(0.22, 1.0, depth);
  gl_FragColor.rgb += mix(vec3(0.35, 0.75, 1.0), vec3(1.0, 0.72, 0.4), uWarm) * pow(max(crease, 0.0), 6.0) * 0.35 * depth;
`;

/** The open bag: printed outside, foil inside, graded from lab-cold to amber, clipped by `cut`. */
function gradeBag(object: THREE.Object3D, look: OpenBagLook): void {
  object.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.castShadow = false;
    o.receiveShadow = false;
    const foil = /alumin/i.test((o.material as THREE.Material).name);
    const m = o.material as THREE.MeshStandardMaterial;
    if (foil) {
      m.side = THREE.DoubleSide;
      m.metalness = 0.92;
      m.roughness = 0.34;
      m.envMapIntensity = 2.6;
    }
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uWarm = look.warm;
      shader.uniforms.uCut = look.cut;
      shader.uniforms.uLight = look.light;
      shader.uniforms.uTop = look.top;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vOpenWorld;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvOpenWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vOpenWorld;\nuniform float uWarm, uCut, uLight, uTop;')
        .replace('void main() {', 'void main() {\n  if (vOpenWorld.y > uCut) discard;')
        .replace('#include <dithering_fragment>', `
          vec3 coldGrade = vec3(0.62, 0.82, 1.05);
          vec3 warmGrade = vec3(1.08, 0.86, 0.66);
          gl_FragColor.rgb *= mix(coldGrade, warmGrade, uWarm) * uLight;
          ${foil ? FOIL : ''}
          // The materialisation front of 14.3, glowing as it eats the open bag from the top.
          gl_FragColor.rgb += vec3(1.0, 0.56, 0.20) * exp(-(uCut - vOpenWorld.y) * 26.0) * step(uCut, 50.0) * 2.2;
          #include <dithering_fragment>`);
    };
    m.customProgramCacheKey = () => `open-bag-${foil ? 'foil' : 'print'}`;
    m.needsUpdate = true;
  });
}

/** A soft cyan haze inside the mouth: the nitrogen, seen from above. */
function nitrogenHaze(): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uAmount: { value: 1 }, uTime: { value: 0 }, uColor: { value: NITROGEN } },
    vertexShader: /* glsl */ `
      varying vec2 vP;
      void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform float uAmount, uTime;
      uniform vec3 uColor;
      varying vec2 vP;
      void main() {
        vec2 q = abs(vP) - vec2(0.62, 0.55);
        float box = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
        float body = 1.0 - smoothstep(-0.35, 0.38, box);
        float swirl = sin(vP.x * 4.0 + uTime * 0.6 + sin(vP.y * 3.0 + uTime * 0.4)) * sin(vP.y * 5.0 - uTime * 0.45 + vP.x * 2.0);
        float wisps = smoothstep(0.1, 0.9, swirl * 0.5 + 0.5);
        float breath = 0.75 + 0.25 * sin(uTime * 1.05);
        gl_FragColor = vec4(uColor * body * (0.25 + 0.75 * wisps) * breath * uAmount * 0.16, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.scale.set(0.1, 0.1 * OPEN_DEPTH * 0.42, 1);
  mesh.renderOrder = 4;
  return mesh;
}

export class OpenBag extends THREE.Group {
  /** Beat values, tweened by the timeline. */
  readonly state = {
    present: 0,
    /** Seconds into 14.2: the chips' clock. */
    clock: 0,
    warm: 0,
    /** The nitrogen leaves through the mouth, 0 → 1. */
    escape: 0,
    /** Taut at the end of 14.2. */
    taut: 0,
    /** World Y of the 14.3 hand-over front (everything above it is gone). */
    cut: 1e3,
  };
  readonly look: OpenBagLook = { warm: { value: 0 }, cut: { value: 1e3 }, light: { value: 1 }, top: { value: 0 } };
  private readonly body = new THREE.Group();
  private readonly shell: THREE.Object3D;
  private readonly haze = nitrogenHaze();
  private readonly nitrogen = new Molecules(18, NITROGEN);
  private readonly gas = (() => {
    const random = specimenRandom(4407);
    return Array.from({ length: 18 }, () => ({
      x: (random() - 0.5) * 2 * INNER_X * 0.9,
      y: 0.035 + random() * 0.10,
      z: (random() - 0.5) * 2 * INNER_Z * 0.85,
      phase: random() * Math.PI * 2,
      size: 0.0022 + random() * 0.0013,
      rate: 0.4 + random() * 0.5,
      order: random(),
      dx: (random() - 0.5) * 0.25,
      dz: (random() - 0.5) * 0.2,
    }));
  })();
  private drops: Drop[] = [];
  private meshes: THREE.InstancedMesh[] = [];
  private readonly words = wordAtlas();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  constructor(private readonly assets: AssetLibrary) {
    super();
    this.shell = bag(assets, true);
    gradeBag(this.shell, this.look);
    this.shell.scale.z = OPEN_DEPTH;
    this.haze.position.y = 0.112;
    this.body.add(this.shell, this.haze, this.nitrogen);
    this.add(this.body);
  }

  async init(): Promise<void> {
    const variants = await preparePackedChips(this.assets);
    const random = specimenRandom(1414);
    const restCount = 46;
    const dropCount = 104;
    const perVariant = Math.ceil((restCount + dropCount) / variants.length) + 2;
    this.meshes = variants.map(({ geometry, map }) => {
      const geo = geometry.clone();
      const word = new THREE.InstancedBufferAttribute(new Float32Array(perVariant).fill(-1), 1);
      geo.setAttribute('aWord', word);
      const mesh = new THREE.InstancedMesh(geo, chipMaterial(map, this.look, this.words), perVariant);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.body.add(mesh);
      return mesh;
    });

    // Landing times: the first chips one by one, then a quickening handful after handful.
    const times: number[] = [];
    const slow = [0.0, 0.62, 1.22, 1.78, 2.3, 2.76];
    times.push(...slow);
    for (let i = slow.length; i < dropCount; i++) {
      const u = (i - slow.length) / (dropCount - slow.length - 1);
      times.push(lerp(3.12, FULL_AT - 0.62, 1 - Math.pow(1 - u, 1.6)) + (random() - 0.5) * 0.05);
    }
    times.sort((a, b) => a - b);

    const level = (t: number) => {
      // The pile climbs with the number of chips that have landed.
      const landed = times.filter((s) => s + 0.6 <= t).length / dropCount;
      return lerp(BASE, RIM - 0.008, smooth(landed, 0, 1) * 0.35 + landed * 0.65);
    };

    let n = 0;
    const extents = new THREE.Box3();
    const place = (rest: THREE.Vector3, quat: THREE.Quaternion, scale: number, word: number): { mesh: THREE.InstancedMesh; index: number } => {
      const mesh = this.meshes[n++ % this.meshes.length];
      const index = mesh.count++;
      // Keep the whole chip inside the pouch's walls, whatever its tilt.
      this.m.compose(rest, quat, this.s.setScalar(scale));
      extents.copy(mesh.geometry.boundingBox!).applyMatrix4(this.m);
      rest.x -= Math.max(0, extents.max.x - WALL_X) - Math.max(0, -WALL_X - extents.min.x);
      rest.z -= Math.max(0, extents.max.z - WALL_Z) - Math.max(0, -WALL_Z - extents.min.z);
      (mesh.geometry.getAttribute('aWord') as THREE.InstancedBufferAttribute).setX(index, word);
      this.m.compose(rest, quat, this.s.setScalar(scale));
      mesh.setMatrixAt(index, this.m);
      return { mesh, index };
    };
    const tilt = new THREE.Euler();
    const restQuat = (wordy: boolean) => {
      if (wordy) tilt.set((random() - 0.5) * 0.36, (random() - 0.5) * 0.3, (random() - 0.5) * 0.36);
      else tilt.set((random() - 0.5) * 1.1, random() * Math.PI * 2, (random() - 0.5) * 1.1);
      return new THREE.Quaternion().setFromEuler(tilt);
    };

    // 14.1: the resting top of the pile, a bit more than half way.
    for (let i = 0; i < restCount; i++) {
      const rest = new THREE.Vector3(
        (random() - 0.5) * 2 * INNER_X, BASE - 0.004 - random() * 0.034, (random() - 0.5) * 2 * INNER_Z);
      place(rest, restQuat(false), 0.75 + random() * 0.3, -1);
    }
    // 14.2: the drops.
    let wordIndex = 0;
    for (let i = 0; i < dropCount; i++) {
      const landAt = times[i] + 0.6;
      const wordy = i >= FIRST_WORD && (i % 3 === 1 || i > dropCount - 14) && i < dropCount - 4;
      const x = i < slow.length ? (random() - 0.5) * 0.9 * INNER_X : (random() - 0.5) * 2 * INNER_X;
      const z = i < slow.length ? (random() - 0.5) * 0.9 * INNER_Z : (random() - 0.5) * 2 * INNER_Z;
      const mound = 0.006 * (1 - (x * x) / (INNER_X * INNER_X));
      const rest = new THREE.Vector3(x, level(landAt) + mound + random() * 0.006, z);
      const quat = restQuat(wordy);
      const scale = wordy ? 0.98 + random() * 0.1 : 0.72 + random() * 0.3;
      const slot = place(rest, quat, scale, wordy ? wordIndex++ % WORDS.length : -1);
      const fall = i < slow.length ? 0.78 : lerp(0.66, 0.5, i / dropCount);
      this.drops.push({
        ...slot,
        start: landAt - fall,
        fall,
        // From the top of the frame (behind the bag, high above it), drifting in.
        from: new THREE.Vector3(x * 0.5 + (random() - 0.5) * 0.08, 0.46 + random() * 0.06, -0.13 - random() * 0.06),
        rest,
        quat,
        spinAxis: new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize(),
        spin: (random() - 0.5) * 7,
        scale,
      });
    }
    for (const mesh of this.meshes) {
      mesh.geometry.getAttribute('aWord').needsUpdate = true;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  update(time: number): void {
    const st = this.state;
    this.visible = st.present > 0.001;
    if (!this.visible) return;
    this.look.warm.value = st.warm;
    this.look.cut.value = st.cut;
    this.look.light.value = 0.35 + 0.65 * st.present;
    this.look.top.value = this.localToWorld(this.v.set(0, 0.156, 0)).y;
    const taut = st.taut * 0.035;
    this.body.scale.set(1 + taut * 0.6, 1, 1 + taut);

    for (const d of this.drops) {
      const u = clamp((st.clock - d.start) / d.fall, 0, 1);
      if (st.clock <= d.start) {
        this.m.makeScale(0, 0, 0);
      } else if (u >= 1) {
        this.m.compose(d.rest, d.quat, this.s.setScalar(d.scale));
      } else {
        // Gravity on the way down, a drift in from the top of the frame, a tumble that settles.
        const down = u * u;
        this.v.set(lerp(d.from.x, d.rest.x, 1 - (1 - u) * (1 - u)), lerp(d.from.y, d.rest.y, down), lerp(d.from.z, d.rest.z, 1 - (1 - u) * (1 - u)));
        this.q.setFromAxisAngle(d.spinAxis, d.spin * (1 - u) * (1 - u)).multiply(d.quat);
        // A tiny settle bounce on landing is not worth it at this size; the scale breathes in instead.
        this.m.compose(this.v, this.q, this.s.setScalar(d.scale * (0.85 + 0.15 * smooth(u, 0, 0.3))));
      }
      d.mesh.setMatrixAt(d.index, this.m);
    }
    for (const mesh of this.meshes) mesh.instanceMatrix.needsUpdate = true;

    // Nitrogen: breathing in the upper half, then out through the mouth, towards the light.
    const gasLeft = 1 - smooth(st.escape, 0.75, 1);
    this.haze.visible = gasLeft > 0.002 && st.cut > 50;
    this.haze.material.uniforms.uAmount.value = (1 - smooth(st.escape, 0, 0.7)) * st.present;
    this.haze.material.uniforms.uTime.value = time;
    this.nitrogen.visible = this.haze.visible;
    if (!this.nitrogen.visible) return;
    this.nitrogen.begin(1.1);
    for (const g of this.gas) {
      const f = time * g.rate + g.phase;
      const out = smooth(st.escape, g.order * 0.55, g.order * 0.55 + 0.42);
      const y = lerp(g.y, 0.42 + g.order * 0.12, out * out);
      this.nitrogen.addMolecule({
        x: g.x + Math.sin(f * 0.9) * 0.006 + g.dx * out,
        y: y + Math.sin(f) * 0.005,
        z: g.z + Math.cos(f * 0.7) * 0.005 + g.dz * out,
        yaw: f * 0.6,
        roll: f * 0.8,
        size: g.size * (1 - smooth(out, 0.55, 1)) * smooth(st.present, 0, 1),
      });
    }
    this.nitrogen.end();
  }
}
