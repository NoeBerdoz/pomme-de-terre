import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { AssetLibrary } from './assets';
import { Compositor } from './compositor';
import type { TransitionKind, WorldContext, WorldId } from './types';
import type { World } from './world';

interface Transition {
  /** Live outgoing world, or null when fading from a frozen snapshot / black. */
  fromWorld: World | null;
  fromTexture: THREE.Texture | null;
  to: World;
  kind: TransitionKind;
  t: number;
  duration: number;
}

const MAX_DPR = 2;
const MIN_DPR = 0.75;
/** Upper bound on drawing-buffer pixels (≈ 2880 × 1620): keeps 4K mirroring at DPR 2 affordable. */
const MAX_PIXELS = 4.7e6;
function budgetDpr(want: number): number {
  return Math.min(want, Math.sqrt(MAX_PIXELS / Math.max(window.innerWidth * window.innerHeight, 1)));
}

/** Owns the renderer, the render loop, the worlds and the transitions between them. */
export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly assets: AssetLibrary;
  readonly compositor = new Compositor();
  readonly worlds = new Map<WorldId, World>();
  ctx!: WorldContext;

  shown: World | null = null;
  private transition: Transition | null = null;
  private clock = new THREE.Timer();
  private time = 0;
  private dpr: number;
  /** Fade from black at the very start (0 → 1). */
  fade = 0;

  /** Frame-time stats for the debug meter. */
  readonly stats = { fps: 60, frameMs: 16.7, dpr: 1, drawCalls: 0, triangles: 0 };
  private perfWindow: number[] = [];
  onFrame: ((dt: number) => void) | null = null;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      stencil: false,
      depth: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.info.autoReset = false; // count every pass of a frame, reset in frame()
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    this.renderer.setPixelRatio(budgetDpr(this.dpr));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.assets = new AssetLibrary(this.renderer);
  }

  async init(onProgress: (label: string, p: number) => void): Promise<void> {
    await this.assets.loadAll((d, n) => onProgress('Modèles', d / n));
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.ctx = {
      renderer: this.renderer,
      assets: this.assets,
      env: { room },
      size: this.drawingSize(),
    };
    this.compositor.setSize(this.ctx.size.width, this.ctx.size.height);
    window.addEventListener('resize', () => this.resize());
  }

  async addWorld(world: World, beatIds: string[]): Promise<void> {
    await world.init(this.ctx, beatIds);
    this.worlds.set(world.id, world);
  }

  /** Compile every shader of every world and render each beat once, so nothing stalls mid-show. */
  async warmUp(beatsByWorld: Map<WorldId, string[]>, onProgress: (p: number) => void): Promise<void> {
    const list = [...this.worlds.values()];
    let i = 0;
    for (const w of list) {
      const restore = w.revealAll();
      await this.renderer.compileAsync(w.scene, w.camera);
      w.render(0);
      restore();
      for (const id of beatsByWorld.get(w.id) ?? []) {
        w.goTo(id, 'snap');
        w.update(0.016, 0);
        w.render(0.016);
      }
      w.goTo((beatsByWorld.get(w.id) ?? [])[0] ?? '', 'snap');
      w.tl.seek(0, false);
      w.currentBeat = null;
      onProgress(++i / list.length);
      await new Promise((r) => setTimeout(r, 0));
    }
    this.compositor.set(null, null, 'cut', 1);
    this.compositor.render(this.renderer, 0);
  }

  start(): void {
    this.clock.connect(document);
    this.renderer.setAnimationLoop(() => this.frame());
  }

  /**
   * Show `to`. With a transition kind, blends from what is on screen now. `liveFrom` keeps the
   * outgoing world animating during the blend; otherwise the current frame is frozen.
   */
  show(to: World, kind: TransitionKind, duration: number, liveFrom: boolean): void {
    this.finishTransition();
    const from = this.shown;
    if (from === to && kind !== 'fade') {
      return;
    }
    let fromTexture: THREE.Texture | null = null;
    let fromWorld: World | null = null;
    if (from && liveFrom && from !== to) {
      fromWorld = from;
      fromTexture = from.target.texture;
    } else if (from || this.fade > 0) {
      fromTexture = this.compositor.capture(this.renderer, this.time);
      if (from && from !== to) from.onHide();
    }
    if (from !== to) {
      to.onShow();
    }
    this.transition = { fromWorld, fromTexture, to, kind, t: 0, duration: Math.max(0.01, duration) };
    this.shown = to;
    if (kind === 'cut') this.finishTransition();
  }

  get inTransition(): boolean {
    return this.transition !== null;
  }

  finishTransition(): void {
    const tr = this.transition;
    if (!tr) return;
    this.transition = null;
    if (tr.fromWorld && tr.fromWorld !== tr.to) tr.fromWorld.onHide();
  }

  private frame(): void {
    this.renderer.info.reset();
    this.clock.update();
    const dt = Math.min(this.clock.getDelta(), 1 / 20);
    this.time += dt;
    this.onFrame?.(dt);

    const tr = this.transition;
    if (tr) {
      tr.t += dt;
      const p = Math.min(tr.t / tr.duration, 1);
      if (tr.fromWorld) {
        tr.fromWorld.update(dt, this.time);
        tr.fromWorld.render(dt);
      }
      tr.to.update(dt, this.time);
      tr.to.render(dt);
      this.compositor.set(tr.fromTexture, tr.to.target.texture, tr.kind, p);
      if (p >= 1) this.finishTransition();
    } else if (this.shown) {
      this.shown.update(dt, this.time);
      this.shown.render(dt);
      this.compositor.set(this.shown.target.texture, null, 'cut', 0);
    } else {
      this.compositor.set(null, null, 'cut', 0);
    }
    this.compositor.material.uniforms.uFade.value = this.fade;
    this.compositor.render(this.renderer, this.time);

    this.measure(dt, !!tr);
  }

  private measure(dt: number, transitioning: boolean): void {
    const info = this.renderer.info;
    this.stats.drawCalls = info.render.calls;
    this.stats.triangles = info.render.triangles;
    this.stats.frameMs = this.stats.frameMs * 0.9 + dt * 1000 * 0.1;
    this.stats.fps = 1000 / this.stats.frameMs;
    this.stats.dpr = this.dpr;
    if (transitioning || document.hidden) {
      this.perfWindow.length = 0;
      return;
    }
    this.perfWindow.push(dt);
    if (this.perfWindow.length >= 120) {
      const sorted = [...this.perfWindow].sort((a, b) => a - b);
      const p75 = sorted[Math.floor(sorted.length * 0.75)];
      this.perfWindow.length = 0;
      // Adaptive resolution: step down when the 75th-percentile frame misses 60 FPS.
      if (p75 > 1 / 52 && this.dpr > MIN_DPR) {
        this.dpr = Math.max(MIN_DPR, +(this.dpr - 0.25).toFixed(2));
        console.info(`[engine] frame p75 ${(p75 * 1000).toFixed(1)} ms → pixel ratio ${this.dpr}`);
        this.renderer.setPixelRatio(this.dpr);
        this.resize();
      }
    }
  }

  private drawingSize(): { width: number; height: number } {
    const v = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    return { width: v.x, height: v.y };
  }

  resize(): void {
    if (!this.ctx) return;
    this.renderer.setPixelRatio(budgetDpr(this.dpr));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    const size = this.drawingSize();
    this.ctx.size = size;
    this.compositor.setSize(size.width, size.height);
    for (const w of this.worlds.values()) w.resize(size.width, size.height);
  }

  /** Current time in seconds since start (for overlays that sync with the 3D). */
  get now(): number {
    return this.time;
  }
}
