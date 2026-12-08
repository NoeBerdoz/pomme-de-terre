import * as THREE from 'three';
import type { AssetLibrary } from '../../core/assets';
import { deepClone } from '../../shared/props';

/**
 * Astra's `life_bag.glb`: a Zweifel Paprika bag whose window holds a week planner
 * (orchestration/reports/astra-assets3.md). Metres, +Y up, +Z front, ~0.22 × 0.32 × 0.085.
 *
 * Each clone gets its own materials, patched with a few uniforms shared by the whole clone:
 * a bottom-to-top materialisation with a hot edge, a global dim and a sweeping film sheen.
 * Clips are evaluated at explicit times (`pose`), never played, so every beat seeks exactly.
 */

export interface LifeBagLook {
  /** World-space Y of the materialisation front; the bag is drawn below it (dir 1) or above it (dir -1). */
  uRevealY: { value: number };
  uRevealOn: { value: number };
  uRevealDir: { value: number };
  uDim: { value: number };
  /** World-space X of the film sheen (step 17, rule 2), and its strength. */
  uSheenX: { value: number };
  uSheen: { value: number };
  uTime: { value: number };
  /** 14.4: a fracture line down the middle of the film, 0 → 1 from the top seal; bag-local frame. */
  uCrack: { value: number };
  uToBag: { value: THREE.Matrix4 };
}

const FILM_PARTS = /film_window|printed_front|crimp_edge|window_weld/;

function patch(material: THREE.Material, look: LifeBagLook, film: boolean): void {
  const mask = { value: film ? 1 : 0 };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, look, { uSheenMask: mask });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLifeWorld;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvLifeWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vLifeWorld;
        uniform float uRevealY, uRevealOn, uRevealDir, uDim, uSheenX, uSheen, uSheenMask, uTime, uCrack;
        uniform mat4 uToBag;`)
      .replace('void main() {', `void main() {
        if (uRevealOn > 0.5 && (vLifeWorld.y - uRevealY) * uRevealDir > 0.0) discard;`)
      .replace('#include <dithering_fragment>', `
        float lifeEdge = uRevealOn * exp(-(uRevealY - vLifeWorld.y) * uRevealDir * 26.0);
        float lifeCrack = 0.0;
        if (uCrack > 0.0) {
          // A jagged hairline at x = 0 (where the two film halves part), running down from the seal.
          vec3 lp = (uToBag * vec4(vLifeWorld, 1.0)).xyz;
          float zig = 0.0035 * sin(lp.y * 410.0) + 0.0022 * sin(lp.y * 1130.0 + 1.7);
          float run = smoothstep(0.0, 0.012, lp.y - mix(0.17, -0.17, min(uCrack, 1.0)));
          lifeCrack = exp(-pow((lp.x - zig) * 900.0, 2.0)) * run * (1.0 - smoothstep(1.0, 2.0, uCrack));
        }
        float lifeSheen = uSheen * uSheenMask * exp(-pow((vLifeWorld.x - uSheenX + vLifeWorld.y * 0.35) * 3.2, 2.0));
        gl_FragColor.rgb = gl_FragColor.rgb * uDim
          + vec3(1.0, 0.56, 0.20) * lifeEdge * 2.2
          + vec3(1.0, 0.86, 0.62) * lifeSheen * 0.55
          + vec3(1.0, 0.78, 0.42) * lifeCrack * 3.2;
        #include <dithering_fragment>`);
  };
  material.customProgramCacheKey = () => 'life-bag-look';
  material.needsUpdate = true;
}

export interface LifeBag {
  root: THREE.Object3D;
  look: LifeBagLook;
  part: (name: string) => THREE.Object3D;
  clips: THREE.AnimationClip[];
}

export function lifeBag(assets: AssetLibrary): LifeBag | null {
  const gltf = assets.get('life_bag');
  if (!gltf) return null;
  const root = deepClone(gltf.scene);
  const look: LifeBagLook = {
    uRevealY: { value: 1e3 },
    uRevealOn: { value: 0 },
    uRevealDir: { value: 1 },
    uDim: { value: 1 },
    uSheenX: { value: -10 },
    uSheen: { value: 0 },
    uTime: { value: 0 },
    uCrack: { value: 0 },
    uToBag: { value: new THREE.Matrix4() },
  };
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.castShadow = false;
    o.receiveShadow = false;
    const film = FILM_PARTS.test(o.name);
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) patch(m, look, film);
  });
  return {
    root,
    look,
    clips: gltf.animations,
    part: (name) => {
      const found = root.getObjectByName(name);
      if (!found) throw new Error(`life_bag: missing part ${name}`);
      return found;
    },
  };
}

interface Rest {
  node: THREE.Object3D;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  scale: THREE.Vector3;
}

interface Channel {
  node: THREE.Object3D;
  property: string;
  sample: THREE.Interpolant;
  /** The clip's first key, the origin of the damping. */
  start: number[];
}

/** Per-clip damping of motion away from the clip's first frame: position axes and rotation. */
export interface Damping {
  position: THREE.Vector3;
  rotation: number;
}

/** Set at runtime by KeyframeTrack.setInterpolation (glTF loader included), not in the typings. */
const interpolant = (track: THREE.KeyframeTrack): THREE.Interpolant =>
  (track as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant();

/**
 * Seekable clip playback on one clone: `pose(name, t)` resets every animated node to its rest
 * pose, then samples that clip's tracks at `t` seconds (or leaves the rest pose with `name` null).
 * The tracks are sampled directly, without an AnimationMixer, whose write cache would skip values
 * it believes are already set after the reset.
 */
export class ClipPoser {
  private readonly rest: Rest[] = [];
  private readonly clips = new Map<string, { duration: number; channels: Channel[]; damping?: Damping }>();
  private readonly q0 = new THREE.Quaternion();
  private readonly p0 = new THREE.Vector3();

  constructor(root: THREE.Object3D, clips: THREE.AnimationClip[]) {
    const nodes = new Set<THREE.Object3D>();
    for (const clip of clips) {
      const channels: Channel[] = [];
      for (const track of clip.tracks) {
        const { nodeName, propertyName } = THREE.PropertyBinding.parseTrackName(track.name);
        const node = root.getObjectByName(nodeName);
        if (!node || !['position', 'quaternion', 'scale'].includes(propertyName)) continue;
        nodes.add(node);
        const sample = interpolant(track);
        channels.push({ node, property: propertyName, sample, start: Array.from(sample.evaluate(0)) });
      }
      this.clips.set(clip.name, { duration: clip.duration, channels });
    }
    for (const node of nodes) {
      this.rest.push({ node, position: node.position.clone(), quaternion: node.quaternion.clone(), scale: node.scale.clone() });
    }
  }

  /** Scale down a clip's motion, e.g. a burst that flies at the lens at hero scale. */
  damp(name: string, damping: Damping): void {
    const clip = this.clips.get(name);
    if (clip) clip.damping = damping;
  }

  duration(name: string): number {
    return this.clips.get(name)?.duration ?? 0;
  }

  pose(name: string | null, time: number): void {
    for (const r of this.rest) {
      r.node.position.copy(r.position);
      r.node.quaternion.copy(r.quaternion);
      r.node.scale.copy(r.scale);
    }
    const clip = name ? this.clips.get(name) : undefined;
    if (!clip) return;
    const t = THREE.MathUtils.clamp(time, 0, clip.duration);
    const damping = clip.damping;
    for (const { node, property, sample, start } of clip.channels) {
      const value = sample.evaluate(t);
      if (property === 'position') {
        node.position.fromArray(value);
        if (damping) node.position.sub(this.p0.fromArray(start)).multiply(damping.position).add(this.p0);
      } else if (property === 'quaternion') {
        node.quaternion.fromArray(value);
        if (damping) node.quaternion.slerp(this.q0.fromArray(start), 1 - damping.rotation);
      } else {
        node.scale.fromArray(value);
      }
    }
  }
}
