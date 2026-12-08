import type * as THREE from 'three';
import type { AssetLibrary } from './assets';

/** The six visual worlds. Each one owns a scene, a camera, a post-processing look and a timeline. */
export type WorldId = 'diorama' | 'wahlen' | 'studio' | 'forensic' | 'lab' | 'intimate';

/** How a world-to-world change looks. See src/core/compositor.ts. */
export type TransitionKind =
  | 'cut'
  | 'fade'
  | 'filmburn'
  | 'redbeam'
  | 'powercut'
  | 'nitrogen'
  | 'velvet';

/** Overlay text placement presets (see src/styles/overlay.css). */
export type Layout =
  | 'title'
  | 'left'
  | 'right'
  | 'top'
  | 'bottom'
  | 'center'
  | 'hud';

/** Overlay look, one per art direction. Defaults to the step's world. */
export type Theme = WorldId;

export interface StepDef {
  /** Stable name for the step's CSS class (`.step-<key>`), kept when steps are renumbered; defaults to `n`. */
  key?: string;
  /** 1–18, as in docs/script-presentation.md. */
  n: number;
  /** 0 = prologue, 1–5 = acts I–V. */
  chapter: number;
  world: WorldId;
  /**
   * Beat ids, in order. One Space press per beat. Each id must exist as a label in the world's
   * timeline (see World.beat()).
   */
  beats: string[];
  layout: Layout;
  theme?: Theme;
  /**
   * Overlay HTML. Elements may carry:
   * - `data-b="k"`: shown from the step's k-th beat (0-based) onwards, hidden before.
   * - `data-delay="s"`: seconds after that beat starts playing before the element appears.
   * - `data-count="315.5"` (+ `data-decimals="1"`): counts up from 0 when it appears.
   */
  html: string;
  /** Transition used when this step enters a different world than the previous step. */
  transitionIn?: TransitionKind;
  /** Duration of that transition, seconds. */
  transitionDuration?: number;
  /** Seconds after the step starts before its text appears (default: 0.35, or 60 % of a world transition). */
  textDelay?: number;
  /** Short presenter cue shown by the N key: one string for the step, or one per beat (so a later beat's cue never shows early). */
  notes: string | string[];
}

export interface Beat {
  /** Global index in the flattened beat list. */
  index: number;
  id: string;
  step: StepDef;
  /** Index of this beat inside its step. */
  inStep: number;
}

export interface WorldContext {
  renderer: THREE.WebGLRenderer;
  assets: AssetLibrary;
  /** Prefiltered environment maps, ready for scene.environment. */
  env: {
    /** Neutral studio room (RoomEnvironment). */
    room: THREE.Texture;
  };
  /** Drawing-buffer size in pixels. */
  size: { width: number; height: number };
}
