import { gsap } from 'gsap';
import type { Engine } from './engine';
import type { Beat, StepDef, WorldId } from './types';

export interface DirectorListener {
  /** A beat became current. `mode` is 'play' for forward steps, 'snap' for back / jumps. */
  onBeat(beat: Beat | null, prev: Beat | null, mode: 'play' | 'snap'): void;
}

/** Flattens the deck into beats and moves the show between them. */
export class Director {
  readonly beats: Beat[] = [];
  /** -1 = pre-show black screen. */
  index = -1;
  private listeners: DirectorListener[] = [];

  constructor(
    readonly steps: StepDef[],
    private engine: Engine,
  ) {
    for (const step of steps) {
      step.beats.forEach((id, inStep) => {
        this.beats.push({ index: this.beats.length, id, step, inStep });
      });
    }
  }

  /** Beat ids per world, in timeline order. */
  beatsByWorld(): Map<WorldId, string[]> {
    const m = new Map<WorldId, string[]>();
    for (const b of this.beats) {
      const list = m.get(b.step.world) ?? [];
      list.push(b.id);
      m.set(b.step.world, list);
    }
    return m;
  }

  listen(l: DirectorListener): void {
    this.listeners.push(l);
  }

  get current(): Beat | null {
    return this.beats[this.index] ?? null;
  }

  next(): void {
    if (this.index >= this.beats.length - 1) return;
    this.go(this.index + 1, 'play');
  }

  prev(): void {
    if (this.index <= -1) return;
    this.go(this.index - 1, 'snap');
  }

  /** Jump to the first beat of a step (1–18). */
  jumpToStep(n: number): void {
    const b = this.beats.find((x) => x.step.n === n);
    if (b) this.go(b.index, 'snap');
  }

  jumpToBeat(index: number): void {
    this.go(Math.max(-1, Math.min(index, this.beats.length - 1)), 'snap');
  }

  private go(target: number, mode: 'play' | 'snap'): void {
    if (target === this.index) return;
    const prev = this.current;
    const beat = this.beats[target] ?? null;
    const e = this.engine;

    // Anything still animating lands on its end state first.
    e.finishTransition();
    if (prev) e.worlds.get(prev.step.world)?.settle();

    this.index = target;

    if (!beat) {
      // Back to the pre-show black.
      gsap.to(e, { fade: 0, duration: 0.6, ease: 'power2.inOut', overwrite: true });
    } else {
      // Cancel any pending fade-to-black (pre-show) before entering a beat.
      gsap.killTweensOf(e, 'fade');
      const world = e.worlds.get(beat.step.world)!;
      if (mode === 'play') {
        const crossing = !prev || prev.step.world !== beat.step.world;
        world.goTo(beat.id, 'play');
        if (!prev) {
          // Opening: fade in from black.
          e.show(world, 'cut', 0, false);
          gsap.fromTo(e, { fade: 0 }, { fade: 1, duration: 2.4, ease: 'power2.inOut', overwrite: true });
        } else if (crossing) {
          e.show(world, beat.step.transitionIn ?? 'fade', beat.step.transitionDuration ?? 1.2, true);
        }
      } else {
        // Instant: freeze the screen, jump, crossfade.
        if (e.fade < 1) gsap.to(e, { fade: 1, duration: 0.4 });
        world.goTo(beat.id, 'snap');
        e.show(world, 'fade', 0.45, false);
      }
    }
    for (const l of this.listeners) l.onBeat(beat, prev, mode);
  }
}
