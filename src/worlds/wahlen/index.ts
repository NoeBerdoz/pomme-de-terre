import * as THREE from 'three';
import { ToneMappingEffect, ToneMappingMode } from 'postprocessing';
import { World } from '../../core/world';
import type { WorldContext } from '../../core/types';
import { footballValley } from './field';
import { NewsreelFilm } from './film';
import { specimenFolio } from './specimen';
import { swissHillside } from './hillside';
import '../../styles/worlds/wahlen.css';

export class WahlenWorld extends World {
  readonly id = 'wahlen' as const;
  private readonly film = new NewsreelFilm();
  private readonly shot = { field: 0, splice: 0, hill: 0, tilt: 0, veil: 0 };
  // 4.1 frames the whole print above the title band: its lower edge must end above « 1590 · … ».
  private readonly framing = { x: -0.17, y: 0.44, z: 2.40, aimX: 0.0, aimY: 0.33, aimZ: 0 };
  private archive!: THREE.Group;
  private valley!: ReturnType<typeof footballValley>;
  private hillside!: ReturnType<typeof swissHillside>;

  build(ctx: WorldContext): void {
    this.camera.near = 0.08;
    this.camera.far = 600;
    this.camera.updateProjectionMatrix();
    this.scene.fog = new THREE.Fog('#827759', 139, 342);

    const sun = new THREE.DirectionalLight('#f1d5a0', 2.7);
    sun.position.set(-52, 33, 40);
    const overcast = new THREE.HemisphereLight('#e0dbb8', '#786247', 1.0);
    this.archive = specimenFolio(ctx.assets.get('potato_plant')?.scene);
    this.valley = footballValley(ctx.assets.get('wahlen_field')?.scene);
    const sprout = ctx.assets.get('wahlen_field')?.scene.getObjectByName('potato_sprout');
    this.hillside = swissHillside(sprout instanceof THREE.Mesh ? sprout : undefined);
    this.scene.add(this.archive, this.valley.group, this.hillside.group, sun, overcast);

    const { framing, shot, valley, hillside } = this;
    this.beat('s4-1590', (tl, t0) => {
      tl.to(framing, { x: 0.055, y: 0.42, z: 2.26, duration: 2.65, ease: 'sine.out' }, t0);
    });

    // 1697–1817: the herbarium plate tilts away into the grain; out of it, a Swiss hillside where
    // lodged wheat fades while the first regular potato furrows open up the slope.
    this.beat('s4-1697', (tl, t0) => {
      tl.to(shot, { tilt: 1, duration: 1.3, ease: 'power2.in' }, t0);
      tl.to(framing, { y: 0.28, z: 2.05, aimY: 0.4, duration: 1.3, ease: 'power2.in' }, t0);
      tl.to(shot, { veil: 1, duration: 0.8, ease: 'sine.in' }, t0 + 0.45);
      tl.set(shot, { hill: 1 }, t0 + 1.25);
      tl.set(framing, { x: -14, y: 15, z: 58, aimX: 4, aimY: 2, aimZ: -12 }, t0 + 1.25);
      tl.to(shot, { veil: 0, duration: 1.1, ease: 'sine.out' }, t0 + 1.3);
      tl.to(framing, { x: -7, y: 12.5, z: 50, aimX: 6, aimY: 1.2, duration: 6.2, ease: 'sine.inOut' }, t0 + 1.25);
      tl.to(hillside.wheat, { value: 0, duration: 2.6, ease: 'sine.inOut' }, t0 + 1.9);
      tl.to(hillside.plough, { value: 1, duration: 5.0, ease: 'sine.inOut' }, t0 + 2.1);
    });

    this.beat('s4-wahlen', (tl, t0) => {
      tl.to(shot, { splice: 0.82, duration: 0.13, ease: 'power1.in' }, t0 + 0.06);
      tl.set(shot, { field: 1, hill: 0 }, t0 + 0.18);
      tl.set(framing, { x: 32, y: 43, z: 147, aimX: 0, aimY: 1.6, aimZ: 5 }, t0 + 0.18);
      tl.to(shot, { splice: 0, duration: 0.33, ease: 'power2.out' }, t0 + 0.19);
      tl.to(framing, { x: 23, y: 39, z: 125, aimY: 1.25, duration: 5.95, ease: 'sine.inOut' }, t0 + 0.18);
      tl.to(valley.density, { value: 1, duration: 0.44 }, t0 + 1.12);
      tl.to(valley.front, { value: 56, duration: 3.78, ease: 'none' }, t0 + 1.26);
      tl.to(valley.front, { value: 75, duration: 0.83, ease: 'sine.out' }, t0 + 5.04);
      tl.to(valley.density, { value: 0, duration: 0.7, ease: 'sine.out' }, t0 + 4.85);
    });
  }

  createEffects() {
    return [this.film, new ToneMappingEffect({ mode: ToneMappingMode.AGX })];
  }

  override resize(width: number, height: number): void {
    // World receives drawing-buffer pixels. Composer.setSize takes CSS pixels.
    const dpr = this.ctx.renderer.getPixelRatio();
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.composer?.setSize(Math.round(width / dpr), Math.round(height / dpr), false);
    this.target.setSize(width, height);
    this.onResize();
  }

  onResize(): void {
    this.valley.dpr.value = this.ctx.renderer.getPixelRatio();
  }

  update(_dt: number, time: number): void {
    const { framing, shot } = this;
    this.camera.position.set(framing.x, framing.y, framing.z);
    this.camera.lookAt(framing.aimX, framing.aimY, framing.aimZ);
    this.archive.visible = shot.field === 0 && shot.hill === 0;
    this.archive.rotation.z = Math.sin(time * 0.35) * 0.0012;
    this.archive.rotation.x = -0.75 * shot.tilt;
    this.hillside.group.visible = shot.hill > 0 && shot.field === 0;
    this.valley.group.visible = shot.field > 0;
    this.valley.update();
    this.film.clock.value = time;
    this.film.specimen.value = shot.field > 0 || shot.hill > 0 ? 0 : 1;
    this.film.veil.value = shot.veil;
    this.film.splice.value = shot.splice;
  }
}
