import * as THREE from 'three';
import type { gsap } from 'gsap';
import { BloomEffect, ToneMappingEffect, ToneMappingMode } from 'postprocessing';
import { World } from '../../core/world';
import type { WorldContext } from '../../core/types';
import { backdrop, blackout } from './stage';
import { historySet, plinthSpacing } from './history';
import { deliverySet } from './delivery';
import { washSet, sliceSet, frySet } from './macro';
import type { ParticleSet } from './particles';
import { revealSet } from './reveal';
import '../../styles/worlds/studio.css';

enum Set {
  Gallery,
  Map,
  Wash,
  Slice,
  Fry,
  Bag,
}

type Dolly = { x: number; y: number; z: number; tx: number; ty: number; tz: number };
const bottleStart: Dolly = { x: -.80, y: 2.30, z: 7.55, tx: -1.62, ty: 1.02, tz: 0 };
const bottleEnd: Dolly = { x: -.56, y: 1.97, z: 6.52, tx: -1.58, ty: 1.04, tz: 0 };
const panEnd: Dolly = { x: plinthSpacing + .11, y: 4.18, z: 5.88, tx: plinthSpacing - 1.56, ty: .61, tz: 0 };
const panClose: Dolly = { x: plinthSpacing - .12, y: 3.45, z: 4.75, tx: plinthSpacing - 1.42, ty: .66, tz: 0 };
const dragonEnd: Dolly = { x: plinthSpacing * 2 + .61, y: 2.27, z: 6.82, tx: plinthSpacing * 2 - 1.57, ty: .92, tz: 0 };
const mapStart: Dolly = { x: -.05, y: 9.65, z: 6.10, tx: -1.82, ty: -1.45, tz: .66 };
const mapEnd: Dolly = { x: -.63, y: 8.53, z: 5.61, tx: -1.78, ty: -1.72, tz: .71 };
const mapTravel: Dolly = { x: -.09, y: 8.92, z: 5.70, tx: -1.76, ty: -1.90, tz: .87 };
const washStart: Dolly = { x: -.59, y: 1.32, z: 8.2, tx: -.03, ty: .18, tz: .05 };
const washEnd: Dolly = { x: .22, y: .83, z: 7.6, tx: -.07, ty: .45, tz: .06 };
const sliceStart: Dolly = { x: -.10, y: .80, z: 8.1, tx: -.11, ty: .11, tz: 0 };
const sliceEnd: Dolly = { x: .29, y: .80, z: 8.6, tx: -.04, ty: .20, tz: 0 };
const fryStart: Dolly = { x: -.41, y: .71, z: 8.2, tx: .11, ty: .16, tz: 0 };
const fryEnd: Dolly = { x: .27, y: .66, z: 7.4, tx: .15, ty: .40, tz: 0 };
const bagStart: Dolly = { x: -.28, y: .43, z: 8.3, tx: .03, ty: -.22, tz: 0 };
const bagEnd: Dolly = { x: .39, y: .58, z: 7.38, tx: 0, ty: -.18, tz: 0 };

export class StudioWorld extends World {
  readonly id = 'studio' as const;
  private readonly set = { index: Set.Gallery };
  private readonly dolly = { ...bottleStart };
  private readonly progress = {
    sizzle: 0, fire: 0, map: 0, pin: 0, reach: 1, travel: 0, splash: 0,
    sweep: 0, separation: 0, oil: 0, lift: 0, coat: 0, turn: 0, exposure: 0,
    birth: 0, pack: 0, trouble: 0,
  };
  private readonly back = backdrop();
  private readonly dip = blackout();
  private sets: THREE.Group[] = [];
  private particles: ParticleSet[] = [];
  private tick: (time: number) => void = () => {};

  build(ctx: WorldContext): void {
    this.camera.fov = 35;
    this.camera.far = 100;
    this.camera.updateProjectionMatrix();
    this.scene.environment = ctx.env.room;
    const history = historySet(ctx.assets);
    const delivery = deliverySet(ctx.assets);
    const wash = washSet(ctx.assets);
    const slice = sliceSet(ctx.assets);
    const fry = frySet(ctx.assets);
    const reveal = revealSet(ctx.assets);
    this.sets = [history.group, delivery.group, wash.group, slice.group, fry.group, reveal.group];
    this.particles = [history.sizzle, wash.droplets, fry.oil, fry.spice];
    this.scene.add(this.back.mesh, this.dip.mesh, ...this.sets);
    this.sets.forEach((set, index) => { set.visible = index === Set.Gallery; });

    const p = this.progress;
    this.tick = (time) => {
      switch (this.set.index) {
        case Set.Gallery: {
          history.oilTime.value = time;
          history.oilHeat.value = p.sizzle;
          history.sizzle.uniforms.uOpacity.value = p.sizzle;
          history.sizzle.mesh.visible = p.sizzle > .005;
          const fluctuation = 1 + .10 * Math.sin(time * 7) + .07 * Math.sin(time * 13.7);
          history.firebox.forEach((material) => { material.emissiveIntensity = .10 + p.fire * (2.8 * fluctuation); });
          history.heat.intensity = p.fire * fluctuation * 4.2;
          history.birth.intensity = p.birth * (6.5 + .5 * Math.sin(time * 1.3));
          break;
        }
        case Set.Map:
          delivery.update(this.camera, time, p.map, p.pin, p.reach, p.travel);
          break;
        case Set.Wash:
          wash.update(time, p.splash);
          break;
        case Set.Slice:
          slice.update(time, p.sweep, p.separation);
          break;
        case Set.Fry:
          fry.update(time, p.oil, p.lift, p.coat, p.pack);
          break;
        case Set.Bag:
          reveal.update(time, p.turn, p.exposure, p.trouble);
          break;
      }
    };

    this.beat('s6-1898', (tl, t0) => {
      tl.to(this.dolly, { ...bottleEnd, duration: 3.15, ease: 'power2.out' }, t0);
    });
    this.beat('s6-meier', (tl, t0) => {
      tl.to(this.dolly, { ...panEnd, duration: 2.85, ease: 'power2.inOut' }, t0);
      tl.to(p, { sizzle: 1, duration: 1.4, ease: 'power2.out' }, t0 + .78);
    });
    this.beat('s6-1958', (tl, t0) => {
      // 1958: the family takes the chips over. The camera leans in, a golden light blooms on the pan.
      tl.to(this.dolly, { ...panClose, duration: 2.6, ease: 'power2.inOut' }, t0);
      tl.to(p, { birth: 1, duration: 1.8, ease: 'sine.inOut' }, t0 + .35);
    });
    this.beat('s6-dragon', (tl, t0) => {
      tl.to(this.dolly, { ...dragonEnd, duration: 2.70, ease: 'power2.inOut' }, t0);
      tl.to(p, { birth: 0, duration: .9, ease: 'sine.inOut' }, t0);
      tl.to(p, { fire: .23, duration: .12, ease: 'power1.in' }, t0 + 1.43);
      tl.to(p, { fire: .07, duration: .10, ease: 'power1.out' }, t0 + 1.55);
      tl.to(p, { fire: 1, duration: 1.5, ease: 'power2.out' }, t0 + 1.65);
    });
    this.beat('s7-map', (tl, t0) => {
      this.changeSet(tl, t0, Set.Map, mapStart);
      tl.to(this.dolly, { ...mapEnd, duration: 3.2, ease: 'power2.out' }, t0 + .24);
      tl.to(p, { map: 1, duration: 2, ease: 'power2.out' }, t0 + .29);
      tl.to(p, { pin: 1, duration: 1.55, ease: 'power2.out' }, t0 + .86);
    });
    this.beat('s7-stats', (tl, t0) => {
      tl.to(this.dolly, { ...mapTravel, duration: 5.5, ease: 'sine.inOut' }, t0);
      tl.to(p, { reach: 0, duration: .36, ease: 'power1.out' }, t0);
      tl.to(p, { travel: 1, duration: 5.7, ease: 'none' }, t0 + .36);
    });
    this.beat('s8-wash', (tl, t0) => {
      this.changeSet(tl, t0, Set.Wash, washStart);
      tl.to(this.dolly, { ...washEnd, duration: 4.65, ease: 'power2.out' }, t0 + .24);
      tl.to(p, { splash: 1, duration: 3.85, ease: 'sine.inOut' }, t0 + .53);
    });
    this.beat('s8-slice', (tl, t0) => {
      this.changeSet(tl, t0, Set.Slice, sliceStart);
      tl.to(p, { sweep: 1, duration: 1.44, ease: 'power2.inOut' }, t0 + .46);
      tl.to(p, { separation: 1, duration: 2.74, ease: 'power2.out' }, t0 + 1.04);
      tl.to(this.dolly, { ...sliceEnd, duration: 3.65, ease: 'sine.inOut' }, t0 + .24);
    });
    this.beat('s8-fry', (tl, t0) => {
      // Friture: the slice drops into the oil and lifts out fried (its own Space press).
      const oil = t0 + .4;
      this.changeSet(tl, t0, Set.Fry, fryStart);
      tl.to(this.dolly, { ...fryEnd, duration: 4.9, ease: 'power2.out' }, t0 + .24);
      tl.to(p, { oil: 1, duration: .29, ease: 'power2.out' }, oil);
      tl.to(p, { lift: 1, duration: 2.2, ease: 'sine.inOut' }, oil);
    });
    this.beat('s8-season', (tl, t0) => {
      // Assaisonnement: the oil glow fades and the paprika coat dusts the chip (its own Space press).
      tl.to(p, { oil: 0, duration: .44, ease: 'sine.inOut' }, t0);
      tl.to(p, { coat: 1, duration: 3.10, ease: 'power1.out' }, t0 + .3);
    });
    this.beat('s8-bag', (tl, t0) => {
      // Ensachage « sous atmosphère protectrice »: the finished chip rises into a cold nitrogen blue.
      tl.to(p, { pack: 1, duration: 2.4, ease: 'sine.inOut' }, t0 + .2);
      tl.to(this.dolly, { x: .16, y: .8, z: 7.75, tx: .08, ty: .68, duration: 3.0, ease: 'sine.inOut' }, t0);
    });
    this.beat('s9', (tl, t0) => {
      this.changeSet(tl, t0, Set.Bag, bagStart, 1.06);
      tl.to(p, { exposure: 1, duration: 2.63, ease: 'power2.inOut' }, t0 + .37);
      tl.to(p, { turn: 1, duration: 4.38, ease: 'power2.inOut' }, t0 + .45);
      tl.to(this.dolly, { ...bagEnd, duration: 4.9, ease: 'power2.out' }, t0 + .24);
    });
    this.beat('s9-probleme', (tl, t0) => {
      // « … mais il a un problème. »: the warm glory drains away, one cold light stays; slow push-in.
      tl.to(p, { trouble: 1, duration: 1.6, ease: 'sine.inOut' }, t0 + .15);
      tl.to(this.dolly, { x: .3, y: .52, z: 6.85, duration: 3.2, ease: 'sine.inOut' }, t0);
    });
  }

  private changeSet(tl: gsap.core.Timeline, t0: number, index: Set, dolly: Dolly, open = .36): void {
    tl.to(this.dip.uniforms.uOpacity, { value: 1, duration: .24, ease: 'power2.in' }, t0);
    tl.set(this.set, { index }, t0 + .24);
    tl.set(this.dolly, dolly, t0 + .24);
    tl.to(this.dip.uniforms.uOpacity, { value: 0, duration: open, ease: 'power2.out' }, t0 + .24);
  }

  onBeat(id: string): void {
    this.ctx.renderer.domElement.dataset.studioBeat = id;
  }

  onHide(): void {
    delete this.ctx.renderer.domElement.dataset.studioBeat;
  }

  update(_dt: number, time: number): void {
    const index = this.set.index;
    for (let i = 0; i < this.sets.length; i++) this.sets[i].visible = i === index;

    this.back.uniforms.uLook.value = index;
    this.back.uniforms.uTime.value = time;
    this.back.uniforms.uWake.value = this.progress.exposure;
    this.back.uniforms.uOil.value = this.progress.oil;
    this.back.uniforms.uCool.value = this.progress.pack;
    this.back.uniforms.uTrouble.value = this.progress.trouble;
    this.dip.mesh.visible = this.dip.uniforms.uOpacity.value > .003;
    this.scene.environmentIntensity = index === Set.Bag ? .47 * this.progress.exposure * (1 - .65 * this.progress.trouble) : .53;

    const d = this.dolly;
    this.camera.position.set(d.x + .034 * Math.sin(time * .54), d.y + .023 * Math.sin(time * .61), d.z);
    this.camera.lookAt(d.tx, d.ty, d.tz);
    for (const system of this.particles) system.uniforms.uTime.value = time;
    this.tick(time);
  }

  onResize(_width: number, height: number): void {
    const pixelScale = height * .5 / Math.tan(THREE.MathUtils.degToRad(this.camera.fov * .5));
    for (const system of this.particles) system.uniforms.uPixelScale.value = pixelScale;
  }

  createEffects() {
    return [
      new BloomEffect({ luminanceThreshold: 1.04, luminanceSmoothing: .25, intensity: .52, radius: .55, levels: 4 }),
      new ToneMappingEffect({ mode: ToneMappingMode.AGX }),
    ];
  }
}
