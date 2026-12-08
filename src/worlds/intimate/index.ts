import * as THREE from 'three';
import { BloomEffect, ToneMappingEffect, ToneMappingMode } from 'postprocessing';
import { World, type GoMode } from '../../core/world';
import type { WorldContext } from '../../core/types';
import { bag, potato } from '../../shared/props';
import { DataField } from './data-field';
import { contactPool, floatingPoints, nightBackdrop } from './lighting';
import { contactY, gildedChip, materialsOf, posed } from './props';
import { LivingPhoto } from './photo';
import { ProtectedBag } from './protect';
import { FULL_AT, OpenBag } from './topdown';
import { TwistBag } from './twist';
import '../../styles/worlds/intimate.css';

const LAST_FLOOR = -1.65;
/** Where the hero bag of 14 and 17 floats, left of the text (layout `right`). */
const BAG_AT = new THREE.Vector3(-2.02, 0.42, 0);
const BAG_SCALE = 10.5;
const MOUTH_Y = BAG_AT.y + 0.156 * BAG_SCALE;

/**
 * The camera: it orbits a target (distance, elevation, azimuth) and shifts its lens sideways
 * (`shift`, a fraction of the frame width) so a hero can sit left of the text without the camera
 * looking at it askew. Elevation ~1.36 is the view from above the open bag (14.1–14.2).
 */
interface Rig {
  tx: number; ty: number; tz: number;
  dist: number; elev: number; azim: number; shift: number;
}
const TOP: Rig = { tx: BAG_AT.x, ty: MOUTH_Y - 0.25, tz: 0, dist: 5.2, elev: 1.2, azim: 0, shift: 0.215 };
const FRONT: Rig = { tx: BAG_AT.x, ty: 0.46, tz: 0, dist: 6.85, elev: 0.0, azim: 0.035, shift: 0.19 };
/** Step 16 onwards: the camera straight in front of the centre, as before. */
const ahead = (y: number, dist: number): Rig => ({ tx: 0, ty: y, tz: 0, dist, elev: 0, azim: 0, shift: 0 });
const FINALE = ahead(0.38, 7.46);

/**
 * Act V (orchestration/review-3/decisions.md, « Act V »). Step 14 in four beats (the bag from above,
 * its filling, the full week, « la chip de trop »), 16 (30,3 %), 17 (the protected life bag, then
 * the living-room photo) and 18 (the zoom into that photo onto the bag, and the finale).
 */
export class IntimateWorld extends World {
  readonly id = 'intimate' as const;
  private readonly lens: Rig = { ...TOP, dist: 5.9, elev: 1.3 };
  private readonly focus = new THREE.Vector3();
  private readonly backdrop = nightBackdrop();
  private readonly motes = floatingPoints('motes', 150);
  private readonly lastPool = contactPool(0, LAST_FLOOR, 3.2, '#9a7048');
  private readonly data = new DataField();
  /** The hero bags' shared pose: top view (0) → front view (1); `flow` drifts the wreck into 16's field. */
  private readonly hero = { turn: 0, flow: 0 };
  private readonly state = {
    /** 18: the bag is in place behind the photo (1), the potato and the chip rise beside it. */
    finale: 0,
    rise: 0,
    breath: 0,
    motes: 0.85,
    /** 17.3: the protected bag steps back for the photo. */
    away: 0,
  };

  private open!: OpenBag;
  private twist!: TwistBag;
  private kept!: ProtectedBag;
  private photo!: LivingPhoto;
  private lastShot!: THREE.Group;
  private sides!: THREE.Group;
  private lastBag!: THREE.Group;
  private renderer!: THREE.WebGLRenderer;
  private full = false;
  private readonly plume = floatingPoints('plume', 236);
  private readonly projected = new THREE.Vector3();

  async build(ctx: WorldContext): Promise<void> {
    this.renderer = ctx.renderer;
    this.camera.fov = 35;
    this.camera.near = 0.1;
    this.camera.far = 40;
    this.camera.updateProjectionMatrix();
    this.scene.environment = ctx.env.room;
    this.scene.environmentIntensity = 0.26;

    const key = new THREE.DirectionalLight('#ffe0b5', 2.30);
    key.position.set(-4.7, 4.6, 2.9);
    const cool = new THREE.DirectionalLight('#8dd9f3', 1.15);
    cool.position.set(4.0, 2.6, -3.0);
    const amber = new THREE.DirectionalLight('#ffb35e', 1.65);
    amber.position.set(-1.8, 3.6, -2.0);
    const fill = new THREE.HemisphereLight('#c8dcee', '#906042', 0.37);
    this.scene.add(key, cool, amber, fill);

    await document.fonts.load('600 86px "Inter Tight Variable"', 'Cours Travail Projets Délais Mails Ménage');

    const models = ctx.assets;
    this.data.root.position.set(2.02, 0.57, 0.12);
    this.data.root.rotation.y = -0.045;

    this.open = new OpenBag(models);
    await this.open.init();
    this.open.scale.setScalar(BAG_SCALE);
    this.open.state.present = 1;

    this.twist = new TwistBag(models);
    await this.twist.init();
    this.twist.scale.setScalar(BAG_SCALE);

    this.kept = new ProtectedBag(models);
    this.kept.position.copy(BAG_AT);
    this.kept.scale.setScalar(BAG_SCALE);
    this.kept.rotation.set(0.03, 0.22, 0);

    this.photo = new LivingPhoto(models, ctx.env.room);

    this.lastShot = new THREE.Group();
    this.sides = new THREE.Group();
    this.lastBag = posed(bag(models, true), 6.6, 0.20, -0.11, -0.078);
    for (const material of materialsOf(this.lastBag)) {
      if (!(material instanceof THREE.MeshStandardMaterial) || !material.map) continue;
      material.emissiveMap = material.map;
      material.emissive.set('#fff1d9');
      material.emissiveIntensity = 0.26;
    }
    this.lastBag.position.set(0, contactY(this.lastBag, LAST_FLOOR), 0.06);
    // A unit-scale anchor follows the lip, even as the bag itself rocks.
    const plumeAnchor = new THREE.Group();
    plumeAnchor.scale.setScalar(1 / this.lastBag.scale.x);
    this.plume.position.y = 0.15 * this.lastBag.scale.x;
    plumeAnchor.add(this.plume);
    this.lastBag.add(plumeAnchor);

    const lastPotato = posed(potato(models), 15.7, 0.21, -0.53, -0.24);
    lastPotato.position.set(-1.87, contactY(lastPotato, LAST_FLOOR), 0.24);
    const lastChip = posed(gildedChip(models), 26, 1.21, 0.21, 0.48);
    lastChip.position.set(1.86, -0.90, 0.15);
    this.sides.add(lastPotato, lastChip);
    this.lastShot.add(this.lastBag, this.sides);
    for (const [x, width, weight] of [[-1.87, 0.91, 0.70], [0, 0.97, 0.68], [1.86, 0.84, 0.28]]) {
      const shadow = contactPool(x, LAST_FLOOR + 0.003, width, '#111018');
      shadow.material.uniforms.uAmount.value = weight;
      shadow.renderOrder = 1;
      (x === 0 ? this.lastShot : this.sides).add(shadow);
    }

    this.scene.add(
      this.backdrop, this.motes, this.lastPool,
      this.open, this.twist, this.data.root, this.kept, this.lastShot, this.photo.card,
    );

    const haze = this.backdrop.material.uniforms;
    haze.uBeams.value = 0;
    haze.uLab.value = 1;
    const motes = this.motes.material.uniforms;
    const open = this.open.state;
    const tw = this.twist.state;
    const kept = this.kept.state;
    const photo = this.photo.state;
    const shot = this.state;
    const hero = this.hero;
    const lens = this.lens;

    // ── 14.1 · Donc, trop remplir un paquet… mauvaise idée. The open bag from above, cold, calm.
    this.beat('s14-top', (tl, t) => {
      tl.to(lens, { ...TOP, duration: 3.2, ease: 'sine.out' }, t);
    }, 3.2);

    // ── 14.2 · On ajoute une poignée… The chips fall, the light warms, the nitrogen leaves, full.
    this.beat('s14-fill', (tl, t) => {
      tl.to(open, { clock: FULL_AT + 1.1, duration: FULL_AT + 1.1, ease: 'none' }, t);
      tl.to(open, { warm: 1, duration: 3.8, ease: 'sine.inOut' }, t + 2.4);
      tl.to(haze.uLab, { value: 0, duration: 3.8, ease: 'sine.inOut' }, t + 2.4);
      tl.to(motes.uWarm, { value: 1, duration: 3.8, ease: 'sine.inOut' }, t + 2.4);
      tl.to(shot, { motes: 0.5, duration: 3.8 }, t + 2.4);
      tl.to(open, { escape: 1, duration: 3.6, ease: 'sine.inOut' }, t + 2.8);
      tl.to(haze.uHalo, { value: 0.55, duration: 2.6, ease: 'sine.inOut' }, t + 4.2);
      tl.to(open, { taut: 1, duration: 1.2, ease: 'sine.out' }, t + FULL_AT - 0.4);
      tl.to(amber, { intensity: 2.4, duration: 3.0 }, t + 3.0);
      tl.to(lens, { dist: 4.85, duration: FULL_AT + 1.1, ease: 'sine.inOut' }, t);
    });

    // ── 14.3 · Ce paquet rempli à 100 %, c'est notre semaine: the camera comes down to the front,
    // and the open bag becomes the life bag from the top down.
    this.beat('s14-agenda', (tl, t) => {
      tl.to(lens, { ...FRONT, duration: 2.7, ease: 'power2.inOut' }, t);
      tl.to(hero, { turn: 1, duration: 2.7, ease: 'power2.inOut' }, t);
      tl.set(tw, { present: 1, pressure: 1 }, t + 0.02);
      tl.to(tw, { reveal: 1, duration: 2.1, ease: 'sine.inOut' }, t + 0.35);
      tl.to(haze.uHalo, { value: 1, duration: 2.2, ease: 'sine.inOut' }, t + 0.6);
    });

    // ── 14.4 · Sans marge, on devient fragile: la chip de trop, a freeze, the crack, the collapse.
    this.beat('s14-choc', (tl, t) => {
      const hit = t + 2.65;
      const resume = hit + 0.15;
      tl.to(tw, { shake: 1, duration: 1.2, ease: 'sine.in' }, t);
      tl.to(lens, { dist: 7.15, ty: 0.5, duration: 2.6, ease: 'sine.inOut' }, t);
      tl.to(tw, { glide: 1, duration: 2.25, ease: 'none' }, t + 0.4);
      // Contact: everything holds still while the fracture runs down the film.
      tl.set(tw, { shake: 0, flash: 1, impact: 0.001 }, hit);
      tl.set(haze.uFlash, { value: 0.45 }, hit);
      tl.to(tw, { crack: 1, duration: 0.15, ease: 'none' }, hit);
      tl.to(tw, { flash: 0, duration: 0.6, ease: 'power2.out' }, resume);
      tl.to(haze.uFlash, { value: 0, duration: 0.7, ease: 'power2.out' }, resume);
      tl.to(tw, { crack: 2, duration: 0.3, ease: 'sine.out' }, resume);
      // Then the week gives way, in slow motion.
      tl.to(tw, { impact: 0.95, duration: 3.0, ease: 'power2.out' }, resume);
      tl.to(tw, { clock: 3.4, duration: 5.6, ease: 'power2.out' }, resume);
      tl.to(tw, { pressure: 0, duration: 0.4 }, resume);
      tl.to(tw, { sink: 1, duration: 3.2, ease: 'power1.in' }, resume + 0.2);
      tl.to(tw, { tail: 3.6, duration: 3.6, ease: 'sine.out' }, resume + 3.0);
      tl.to(tw, { wreck: 0.2, duration: 3.0, ease: 'sine.inOut' }, resume + 2.8);
      tl.to(haze.uHalo, { value: 0, duration: 1.2 }, resume);
      tl.to(haze.uHaze, { value: 1, duration: 3.5, ease: 'sine.inOut' }, resume + 0.3);
      tl.to(lens, { ty: 0.4, dist: 7.5, duration: 5.0, ease: 'sine.inOut' }, resume);
    });

    // ── 16 · 30,3 %: the last crumbs drift right and fade into the data field.
    this.beat('s16', (tl, t) => {
      tl.to(hero, { flow: 1, duration: 2.4, ease: 'sine.in' }, t);
      tl.to(tw, { wreck: 0, duration: 1.5, ease: 'sine.in' }, t + 0.2);
      tl.set(tw, { present: 0 }, t + 1.75);
      tl.to(haze.uHaze, { value: 0, duration: 1.4 }, t + 0.2);
      tl.to(haze.uData, { value: 1, duration: 1.30 }, t + 0.35);
      tl.to(lens, { ...ahead(0.56, 7.15), duration: 1.9, ease: 'sine.inOut' }, t);
      tl.to(this.data.state, { reveal: 1, duration: 1.38, ease: 'sine.out' }, t + 0.54);
      tl.to(this.data.state, { loss: 1, duration: 3.45, ease: 'sine.inOut' }, t + 1.46);
      tl.to(amber, { intensity: 1.5, duration: 1.2 }, t);
    });

    // ── 17 · Protéger son paquet: the same bag, kept whole.
    this.beat('s17-air', (tl, t) => {
      tl.to(this.data.state, { reveal: 0, duration: 1.10, ease: 'sine.inOut' }, t);
      tl.to(haze.uData, { value: 0, duration: 1.1 }, t);
      tl.to(haze.uAir, { value: 1.0, duration: 3.5, ease: 'sine.inOut' }, t + 0.62);
      tl.set(kept, { present: 1 }, t + 0.2);
      tl.to(kept, { reveal: 1, duration: 1.7, ease: 'sine.inOut' }, t + 0.25);
      tl.to(kept, { air: 1, duration: 2.6, ease: 'sine.inOut' }, t + 1.2);
      tl.to(lens, { ...ahead(0.5, 7.9), duration: 3.2, ease: 'sine.inOut' }, t);
      tl.to(cool, { intensity: 2.0, duration: 3.0, ease: 'sine.inOut' }, t + 1.05);
      tl.to(key, { intensity: 2.9, duration: 2.4, ease: 'sine.inOut' }, t + 0.3);
      tl.to(haze.uHalo, { value: 0.42, duration: 2.6, ease: 'sine.inOut' }, t + 0.4);
    });

    this.beat('s17-film', (tl, t) => {
      tl.to(kept, { film: 1, duration: 1.6, ease: 'sine.inOut' }, t + 0.1);
      tl.to(kept, { sheen: 1, duration: 2.2, ease: 'sine.inOut' }, t + 0.2);
      tl.to(haze.uAir, { value: 1.25, duration: 2.7, ease: 'sine.inOut' }, t);
      tl.to(amber, { intensity: 2.35, duration: 2.7, ease: 'sine.inOut' }, t);
      tl.to(lens, { dist: 7.6, duration: 2.8, ease: 'sine.inOut' }, t);
    });

    // ── 17.3 · Évite l'oxydation: the bag steps back, the living-room photo develops, large.
    this.beat('s17-crisp', (tl, t) => {
      tl.to(shot, { away: 1, duration: 2.2, ease: 'sine.inOut' }, t);
      tl.to(kept, { present: 0, duration: 1.5, ease: 'sine.in' }, t + 0.3);
      tl.to(photo, { present: 1, duration: 2.6, ease: 'sine.inOut' }, t + 0.45);
      tl.to(haze.uAir, { value: 0.4, duration: 2.4, ease: 'sine.inOut' }, t);
      tl.to(haze.uHalo, { value: 0.8, duration: 2.6, ease: 'sine.inOut' }, t);
      tl.to(key, { intensity: 3.4, duration: 2.88, ease: 'sine.inOut' }, t);
    }, 3.1);

    // ── 18 · The push into the photo, onto the bag in the presenter's hand, then the last frame.
    this.beat('s18', (tl, t) => {
      tl.to(photo, { zoom: 1, duration: 3.7, ease: 'power2.inOut' }, t);
      tl.set(shot, { finale: 1 }, t + 1.9);
      tl.to(lens, { ...FINALE, duration: 1.4, ease: 'sine.inOut' }, t);
      tl.to(haze.uAir, { value: 0, duration: 1.2 }, t);
      tl.to(haze.uHalo, { value: 0, duration: 1.0 }, t);
      tl.to(haze.uFinale, { value: 1.32, duration: 2.6, ease: 'sine.inOut' }, t + 1.0);
      tl.to(key, { intensity: 4.35, duration: 2.65 }, t + 0.48);
      tl.to(key.position, { x: -3.6, z: 4.8, duration: 2.65 }, t + 0.48);
      tl.to(key.color, { g: 0.69, b: 0.42, duration: 2.65 }, t + 0.48);
      tl.to(fill, { intensity: 0.64, duration: 2.65 }, t + 0.48);
      tl.to(cool, { intensity: 1.03, duration: 2.65 }, t);
      tl.to(amber, { intensity: 3.35, duration: 2.65 }, t);
      tl.to(this.lastPool.material.uniforms.uAmount, { value: 0.91, duration: 2.3 }, t + 1.2);
      // The pack in the hand lands on step 18's bag: dissolve, then the potato and the chip rise.
      tl.to(photo, { fade: 0, duration: 0.9, ease: 'sine.inOut' }, t + 3.55);
      tl.to(shot, { rise: 1, duration: 2.2, ease: 'power2.out' }, t + 3.9);
      tl.to(shot, { breath: 1, duration: 2.54, ease: 'sine.inOut' }, t + 4.3);
    });

    this.photo.prerender(ctx.renderer);
    this.update(0, 0);
  }

  override onResize(width: number, height: number): void {
    this.backdrop.material.uniforms.uAspect.value = width / height;
    for (const points of [this.plume, this.motes]) points.material.uniforms.uHeight.value = height;
    this.twist?.resize(height);
    this.data.resize(height);
    if (this.photo) {
      const cap = Math.min(1, 1920 / width);
      this.photo.setSize(Math.round(width * cap), Math.round(height * cap));
      this.matchFinale();
    }
  }

  /** Where step 18's open bag stands in the frame, so the photo's pack lands right on it. */
  private matchFinale(): void {
    const eye = new THREE.PerspectiveCamera(this.camera.fov, this.camera.aspect, this.camera.near, this.camera.far);
    this.place(eye, FINALE, 0);
    const y = this.lastShot.position.y;
    const turn = this.lastBag.rotation.y;
    this.lastShot.position.y = 0;
    this.lastBag.rotation.y = -0.11;
    this.lastShot.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.lastBag.children[0], true);
    this.lastShot.position.y = y;
    this.lastBag.rotation.y = turn;
    const min = new THREE.Vector3(Infinity, Infinity, Infinity);
    const max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
    const p = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(eye);
      min.min(p);
      max.max(p);
    }
    this.photo.setMatch((min.x + max.x) / 2, (min.y + max.y) / 2, max.y - min.y);
  }

  /** Put a camera on a rig pose, with optional ambient drift. */
  private place(camera: THREE.PerspectiveCamera, rig: Rig, time: number): void {
    const c = Math.cos(rig.elev);
    this.focus.set(rig.tx, rig.ty, rig.tz);
    camera.position.set(
      rig.tx + rig.dist * Math.sin(rig.azim) * c + Math.sin(time * 0.46) * 0.029,
      rig.ty + rig.dist * Math.sin(rig.elev) + Math.sin(time * 0.54) * 0.026,
      rig.tz + rig.dist * Math.cos(rig.azim) * c,
    );
    camera.lookAt(this.focus);
    // setViewOffset also sets the aspect to fullWidth / fullHeight: keep the frame's own.
    const aspect = camera.aspect;
    if (Math.abs(rig.shift) > 1e-4) camera.setViewOffset(aspect, 1, rig.shift * aspect, 0, aspect, 1);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  override onBeat(id: string, mode: GoMode): void {
    // Step 14's text pages swap per beat (src/styles/worlds/intimate.css).
    const overlay = document.getElementById('overlay');
    if (!overlay) return;
    overlay.dataset.act5 = id;
    this.syncFull(overlay, mode === 'snap');
  }

  override onHide(): void {
    const overlay = document.getElementById('overlay');
    if (!overlay) return;
    delete overlay.dataset.act5;
    delete overlay.dataset.act5Full;
  }

  /** 14.2: the first title gives way to the second when the pile reaches the rim. */
  private syncFull(overlay: HTMLElement, snap: boolean): void {
    const full = this.open.state.clock >= FULL_AT;
    if (full === this.full && (overlay.dataset.act5Full !== undefined) === full) return;
    this.full = full;
    if (snap) {
      overlay.dataset.act5Snap = '';
      requestAnimationFrame(() => requestAnimationFrame(() => delete overlay.dataset.act5Snap));
    }
    if (full) overlay.dataset.act5Full = '';
    else delete overlay.dataset.act5Full;
  }

  override createEffects() {
    return [
      new BloomEffect({ intensity: 0.34, luminanceThreshold: 0.67, luminanceSmoothing: 0.27, levels: 4, radius: 0.55 }),
      new ToneMappingEffect({ mode: ToneMappingMode.AGX }),
    ];
  }

  override update(_dt: number, time: number): void {
    const shot = this.state;
    this.place(this.camera, this.lens, time);
    const haze = this.backdrop.material.uniforms;
    haze.uTime.value = time;

    // The hero bags share one pose: level for the view from above, turned a little for the front.
    const turn = this.hero.turn;
    const flow = this.hero.flow;
    const bob = Math.sin(time * 0.52) * 0.035;
    const tw = this.twist.state;
    for (const hero of [this.open, this.twist]) {
      hero.position.set(BAG_AT.x + flow * 2.2, BAG_AT.y + bob * (1 - tw.sink), BAG_AT.z - flow * 0.6);
      hero.rotation.set(0.03 * turn, 0.2 * turn + Math.sin(time * 0.31) * 0.03 * (1 - tw.pressure) * turn, 0);
    }
    this.twist.update(time);
    // The open bag gives way to the life bag along the same front, then leaves the scene.
    this.open.state.cut = tw.reveal > 0.0005 ? this.twist.front() : 1e3;
    this.open.state.present = tw.reveal < 0.999 ? 1 : 0;
    this.open.update(time);

    this.kept.position.set(BAG_AT.x - shot.away * 0.7, BAG_AT.y - shot.away * 0.2, -shot.away * 2.4);
    this.kept.rotation.y = 0.22 + Math.sin(time * 0.29) * 0.05;
    this.kept.update(time);
    const anchor = this.twist.visible ? this.twist.position : this.kept.position;
    this.projected.copy(anchor).project(this.camera);
    haze.uBag.value.set(this.projected.x * this.camera.aspect / 1.77778, this.projected.y);

    this.motes.visible = shot.motes > 0.002;
    this.motes.material.uniforms.uTime.value = time;
    this.motes.material.uniforms.uAmount.value = shot.motes;
    this.lastPool.visible = this.lastPool.material.uniforms.uAmount.value > 0.002;

    this.data.update(time);

    this.lastShot.visible = shot.finale > 0.002;
    this.sides.visible = shot.rise > 0.002;
    this.sides.position.y = -2.35 * (1 - shot.rise);
    this.lastBag.rotation.y = -0.11 + Math.sin(time * 0.47) * 0.055 * shot.rise;
    this.plume.material.uniforms.uAmount.value = shot.breath;
    this.plume.material.uniforms.uTime.value = time;

    this.photo.update(this.renderer, time);

    const overlay = document.getElementById('overlay');
    if (overlay && overlay.dataset.act5) this.syncFull(overlay, false);
  }
}
