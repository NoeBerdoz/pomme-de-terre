import * as THREE from 'three';
import type { AssetLibrary } from '../../core/assets';
import { ClipPoser, lifeBag, type LifeBag } from './lifebag';
import { gildedChip } from './props';
import { crumbs, shards } from './shatter';

/**
 * Steps 14.3–14.4: the life bag (life_bag.glb), seen from the front. Bag units (~0.22 × 0.32).
 *
 * - 14.3: it materialises from the top down out of the open bag of 14.2 (`reveal`), the packed
 *   week in its window (Cours · Travail · Projets · Délais · Mails · Ménage · Révisions), taut.
 * - 14.4 « la chip de trop »: the bag trembles; one tiny ordinary chip glides down and touches
 *   the top seal; a ~150 ms freeze; a hairline fracture runs down the film; `Impact` bursts the
 *   week in slow motion into golden crumbs and shards (the step-12 crash, mirrored), and the
 *   wreck settles into the warm dark.
 *
 * Every beat value lives in `state`, tweened by the world's timeline; `update` adds ambient life.
 */

const smooth = THREE.MathUtils.smoothstep;
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const SEAL = 0.161;
/** The chip's resting height on the seal, and where it glides in from (top of the frame). */
const TOUCH = new THREE.Vector3(0.012, SEAL + 0.006, 0.004);
const FROM = new THREE.Vector3(0.10, 0.31, 0.03);

interface Drift {
  node: THREE.Object3D;
  end: THREE.Vector3;
  turn: THREE.Quaternion;
  velocity: THREE.Vector3;
  axis: THREE.Vector3;
  rate: number;
}

export class TwistBag extends THREE.Group {
  /** Beat values, tweened by the timeline. */
  readonly state = {
    present: 0,
    /** Materialisation from the top down, 0 → 1. */
    reveal: 0,
    pressure: 0,
    shake: 0,
    /** The chip of too much, gliding down: 0 → 1 = it touches the seal. */
    glide: 0,
    /** It slides off and drops with the wreck. */
    sink: 0,
    squash: 0,
    /** Fracture line, 0 → 1 down the film, 1 → 2 fading. */
    crack: 0,
    /** `Impact` clip time, seconds. */
    impact: 0,
    /** Seconds of free drift after the clip. */
    tail: 0,
    /** Crumb simulation clock, seconds. */
    clock: 0,
    wreck: 1,
    flash: 0,
  };
  private readonly body = new THREE.Group();
  private readonly life: LifeBag | null;
  private poser: ClipPoser | null = null;
  private drift: Drift[] = [];
  private window: THREE.Mesh[] = [];
  private readonly last = new THREE.Group();
  private readonly shards: ReturnType<typeof shards>;
  private readonly crumbs = crumbs();
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private readonly e = new THREE.Euler();

  constructor(assets: AssetLibrary) {
    super();
    this.life = lifeBag(assets);
    this.shards = shards(assets);
    if (this.life) {
      this.body.add(this.life.root);
      this.life.look.uRevealDir.value = -1;
    }
    // An ordinary chip, real size against the bag: almost nothing.
    const chip = gildedChip(assets);
    chip.scale.setScalar(0.78);
    this.last.add(chip);
    this.add(this.body, this.last, this.shards, this.crumbs);
  }

  async init(): Promise<void> {
    const life = this.life;
    if (!life) return;
    const poser = new ClipPoser(life.root, life.clips);
    this.poser = poser;
    // At hero scale the burst must stay in the bag's plane and next to it, not fly at the lens.
    poser.damp('Impact', { position: new THREE.Vector3(0.42, 0.62, 0.14), rotation: 0.6 });
    this.window = ['film_window_left', 'film_window_right'].map((n) => life.part(n) as THREE.Mesh);
    // Measure how each fragment leaves the clip, so it can keep drifting after it, analytically.
    const end = poser.duration('Impact');
    const names: string[] = ['film_left', 'film_right'];
    life.part('packed_week').traverse((o) => { if (o.name.startsWith('shard_')) names.push(o.name); });
    const before = new Map<string, { p: THREE.Vector3; q: THREE.Quaternion }>();
    poser.pose('Impact', end - 0.08);
    for (const n of names) {
      const node = life.part(n);
      before.set(n, { p: node.position.clone(), q: node.quaternion.clone() });
    }
    poser.pose('Impact', end);
    this.drift = names.map((n) => {
      const node = life.part(n);
      const was = before.get(n)!;
      const velocity = node.position.clone().sub(was.p).divideScalar(0.08);
      // Keep the wreck in its plane and off the text: it settles downwards, not at the lens.
      velocity.z *= 0.25;
      velocity.x *= velocity.x > 0 ? 0.45 : 0.8;
      const delta = node.quaternion.clone().multiply(was.q.clone().invert());
      const angle = 2 * Math.acos(clamp(delta.w, -1, 1));
      const axis = angle > 1e-4 ? new THREE.Vector3(delta.x, delta.y, delta.z).normalize() : new THREE.Vector3(0, 1, 0);
      return { node, end: node.position.clone(), turn: node.quaternion.clone(), velocity, axis, rate: angle / 0.08 };
    });
    poser.pose(null, 0);
  }

  resize(height: number): void {
    this.crumbs.material.uniforms.uHeight.value = height;
  }

  /** World Y of the materialisation front (top of the bag → bottom), for the open bag to match. */
  front(): number {
    const st = this.state;
    this.v.set(0, lerp(SEAL + 0.04, -SEAL - 0.03, st.reveal), 0);
    return this.localToWorld(this.v).y;
  }

  update(time: number): void {
    const st = this.state;
    this.visible = st.present > 0.001;
    if (!this.visible) return;

    // Body: taut under pressure, squash on contact, a fine tremor before it.
    const swell = st.pressure * 0.03 * (st.impact > 0 ? 0 : 1);
    this.body.scale.set(1 + swell + st.squash * 0.03, 1 - st.squash * 0.035, 1 + swell * 1.5 + st.squash * 0.02);
    const tremor = st.shake * 0.0011;
    this.body.position.set(
      Math.sin(time * 71.0) * tremor + Math.sin(time * 43.0) * tremor * 0.6,
      -st.squash * 0.004 + Math.cos(time * 63.0) * tremor * 0.7,
      0,
    );
    this.updateMatrixWorld(true);

    this.updateLife(time);
    this.updateChip(time);

    const burst = st.clock > 0.0005;
    this.shards.visible = burst && st.wreck > 0.002;
    this.crumbs.visible = this.shards.visible;
    for (const mat of [this.shards.material, this.crumbs.material]) {
      mat.uniforms.uClock.value = st.clock;
      mat.uniforms.uLight.value = st.wreck;
    }
    this.shards.material.uniforms.uHeat.value = 0.45 * (1 - smooth(st.clock, 0.0, 0.5));
  }

  private updateChip(time: number): void {
    const st = this.state;
    this.last.visible = st.glide > 0.0005 && st.wreck > 0.002;
    if (!this.last.visible) return;
    // A leaf, not a stone: it sways left and right as it glides down, and comes to rest flat.
    const g = st.glide;
    const sway = Math.sin(g * Math.PI * 2.5) * (1 - g) * 0.05;
    this.v.copy(FROM).lerp(TOUCH, g * g * (3 - 2 * g));
    this.v.x += sway;
    this.v.y -= st.sink * 0.42;
    this.v.x -= st.sink * 0.05;
    this.last.position.copy(this.v);
    this.e.set(
      0.18 + Math.sin(g * Math.PI * 2.5 + 0.8) * 0.5 * (1 - g) + st.sink * 2.1,
      0.6 - g * 0.5 + Math.sin(time * 0.6) * 0.04 * (1 - st.sink),
      Math.cos(g * Math.PI * 2.5) * 0.45 * (1 - g) - st.sink * 1.4,
    );
    this.last.rotation.copy(this.e);
  }

  private updateLife(time: number): void {
    const life = this.life;
    const poser = this.poser;
    if (!life || !poser) return;
    const st = this.state;
    life.root.visible = st.reveal > 0.001 && st.wreck > 0.002;
    if (!life.root.visible) return;
    life.look.uRevealY.value = this.front();
    life.look.uRevealOn.value = st.reveal < 0.999 ? 1 : 0;
    life.look.uDim.value = 0.25 + 0.75 * st.wreck + st.flash * 0.5;
    life.look.uTime.value = time;
    life.look.uCrack.value = st.crack;
    life.look.uToBag.value.copy(life.root.matrixWorld).invert();
    if (st.impact > 0) {
      poser.pose('Impact', st.impact);
      if (st.tail > 0) this.applyDrift(st.tail);
    } else {
      // The packed week (14.3 onwards): every day full, no nitrogen left.
      poser.pose('Fill_week', poser.duration('Fill_week'));
    }
    for (const w of this.window) {
      if (w.morphTargetInfluences) w.morphTargetInfluences.fill(st.impact > 0 ? 0 : st.pressure);
    }
  }

  private applyDrift(tail: number): void {
    const travel = (1 - Math.exp(-tail * 0.8)) / 0.8;
    for (const d of this.drift) {
      d.node.position.copy(d.end).addScaledVector(d.velocity, travel * 0.55);
      d.node.position.y -= 0.05 * tail * tail;
      this.q.setFromAxisAngle(d.axis, d.rate * travel * 0.5);
      d.node.quaternion.copy(this.q).multiply(d.turn);
    }
  }
}
