import * as THREE from 'three';
import { gsap } from 'gsap';
import {
  EffectComposer,
  RenderPass,
  EffectPass,
  CopyPass,
  ToneMappingEffect,
  ToneMappingMode,
  SMAAEffect,
  type Effect,
  type Pass,
} from 'postprocessing';
import type { WorldContext, WorldId } from './types';

export type GoMode = 'play' | 'snap';

/**
 * Base class for the six worlds.
 *
 * ## The contract
 *
 * A world is a self-contained 3D scene with its own camera, post-processing look and one GSAP
 * timeline (`this.tl`, paused, never played directly). The timeline holds every beat of the world
 * in order: a **label per beat id marks the settled END state of that beat**, and the animation of
 * a beat sits between the previous label (or 0) and its own label. Author beats with
 * `this.beat(id, (tl, t0) => { ... })` inside `build()`.
 *
 * - Forward (`Space`): the engine seeks to the previous label of this world, then tweens the
 *   timeline to the beat's label at natural speed. Entering a world plays its first segment from 0.
 * - Backward / jumps: the engine seeks straight to the label (instant, the compositor crossfades).
 *
 * So every beat's state must be a pure function of timeline time: animate with `tl.to` / `tl.fromTo`
 * / `tl.set` on positions, rotations, scales, material values and shader uniforms, or on plain
 * "progress" objects that `update()` reads. Never use `tl.from` (immediateRender breaks seeking),
 * never start free-running tweens from callbacks, never accumulate state from frame deltas for
 * anything that belongs to a beat. Ambient life (floating, dust, shimmer, pulses) goes in
 * `update(dt, time)` and may use time freely.
 *
 * `onBeat(id, mode)` is called on every beat change if you need to swap something discrete.
 */
export abstract class World {
  abstract readonly id: WorldId;
  readonly scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera = new THREE.PerspectiveCamera(35, 16 / 9, 0.01, 1000);
  readonly tl: gsap.core.Timeline = gsap.timeline({ paused: true });

  /** Id of the beat this world currently shows (or is animating to). */
  currentBeat: string | null = null;

  composer!: EffectComposer;
  /** Final image of this world, linear colour, read by the compositor. */
  readonly target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    stencilBuffer: false,
  });

  protected ctx!: WorldContext;
  private playTween: gsap.core.Tween | null = null;
  private labels: string[] = [];

  /** Build the scene, lights, objects and the timeline (with one `beat()` per beat id). */
  abstract build(ctx: WorldContext): Promise<void> | void;

  /**
   * The post-processing effects for this world's look, in order. They run in one EffectPass after
   * the scene render. Default: ACES-like AgX tone mapping + SMAA. Override to add bloom, grain,
   * vignette, depth of field, colour grading… and keep a ToneMappingEffect in the list.
   */
  createEffects(_ctx: WorldContext): Effect[] {
    return [new SMAAEffect(), new ToneMappingEffect({ mode: ToneMappingMode.AGX })];
  }

  /**
   * Extra passes after the main EffectPass, for effects that cannot share a pass (e.g. a second
   * EffectPass with a convolution effect, or a custom ShaderPass). Default: none.
   */
  createExtraPasses(_ctx: WorldContext): Pass[] {
    return [];
  }

  /** Per-frame ambient animation. `dt` and `time` in seconds. Called only while the world is shown. */
  update(_dt: number, _time: number): void {}

  /** Called on every beat change of this world, after the timeline was positioned or set playing. */
  onBeat(_id: string, _mode: GoMode): void {}

  /** Called when the world becomes visible / stops being visible. */
  onShow(): void {}
  onHide(): void {}

  // ---------------------------------------------------------------- authoring helpers

  /**
   * Author one beat. `fn` adds tweens to `tl` at absolute times `>= t0` (e.g. `tl.to(x, {...}, t0 + 0.5)`).
   * The beat's label is placed at the end of what `fn` added, or at `t0 + minDuration` if later.
   */
  protected beat(
    id: string,
    fn: (tl: gsap.core.Timeline, t0: number) => void,
    minDuration = 0.001,
  ): void {
    const t0 = this.tl.duration();
    fn(this.tl, t0);
    const end = Math.max(this.tl.duration(), t0 + minDuration);
    if (end > this.tl.duration()) this.tl.set({}, {}, end);
    this.tl.addLabel(id, end);
    this.labels.push(id);
  }

  // ---------------------------------------------------------------- engine side

  /** @internal */
  async init(ctx: WorldContext, beatIds: string[]): Promise<void> {
    this.ctx = ctx;
    await this.build(ctx);
    for (const id of beatIds) {
      if (this.tl.labels[id] === undefined) {
        console.warn(`[${this.id}] missing timeline label for beat "${id}", adding an empty one`);
        this.beat(id, () => {});
      }
    }
    const composer = new EffectComposer(ctx.renderer, { frameBufferType: THREE.HalfFloatType });
    composer.addPass(new RenderPass(this.scene, this.camera));
    composer.addPass(new EffectPass(this.camera, ...this.createEffects(ctx)));
    for (const p of this.createExtraPasses(ctx)) composer.addPass(p);
    const copy = new CopyPass(this.target);
    composer.addPass(copy);
    for (const p of composer.passes) p.renderToScreen = false;
    this.composer = composer;
    this.resize(ctx.size.width, ctx.size.height);
    this.tl.seek(0, false);
  }

  /** @internal */
  resize(width: number, height: number): void {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    // EffectComposer.setSize takes CSS-pixel sizes and applies the renderer's pixel ratio itself.
    const dpr = this.ctx?.renderer.getPixelRatio() ?? 1;
    this.composer?.setSize(Math.round(width / dpr), Math.round(height / dpr), false);
    this.target.setSize(width, height);
    this.onResize(width, height);
  }

  /** Hook for worlds with size-dependent materials. */
  onResize(_width: number, _height: number): void {}

  /** @internal Render the world into `this.target`. */
  render(dt: number): void {
    this.composer.render(dt);
  }

  /** @internal */
  goTo(id: string, mode: GoMode): void {
    this.playTween?.kill();
    this.playTween = null;
    const at = this.tl.labels[id];
    if (at === undefined) return;
    if (mode === 'snap') {
      this.tl.seek(at, false);
    } else {
      const i = this.labels.indexOf(id);
      const from = i > 0 ? this.tl.labels[this.labels[i - 1]] : 0;
      this.tl.seek(from, false);
      this.playTween = this.tl.tweenTo(at, { ease: 'none' });
    }
    this.currentBeat = id;
    this.onBeat(id, mode);
  }

  /** @internal Finish any beat animation instantly. */
  settle(): void {
    if (this.playTween && this.currentBeat) {
      this.playTween.kill();
      this.playTween = null;
      this.tl.seek(this.tl.labels[this.currentBeat], false);
    }
  }

  /** @internal Make every object visible for shader warm-up, returning a restore function. */
  revealAll(): () => void {
    const hidden: THREE.Object3D[] = [];
    this.scene.traverse((o) => {
      if (!o.visible) {
        hidden.push(o);
        o.visible = true;
      }
    });
    return () => hidden.forEach((o) => (o.visible = false));
  }

  get beatIds(): readonly string[] {
    return this.labels;
  }
}
