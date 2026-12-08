import { gsap } from 'gsap';
import type { Beat, StepDef } from '../core/types';
import type { DirectorListener } from '../core/director';
import { CHAPTERS } from '../deck';

const NNBSP = ' '; // narrow no-break space
const NBSP = ' '; // no-break space: a colon and % get a full-width one (a narrow one reads as none on a TV)

/** French typography: a no-break space before : and %, narrow ones before ; ! ? » and after «. */
function frenchSpaces(root: HTMLElement): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  for (const t of nodes) {
    t.data = t.data
      .replace(/ ([:%])/g, `${NBSP}$1`)
      .replace(/ ([;!?»])/g, `${NNBSP}$1`)
      .replace(/« /g, `«${NNBSP}`)
      .replace(/'/g, '’');
  }
}

const formatters = new Map<number, Intl.NumberFormat>();
function formatCount(v: number, decimals: number): string {
  let f = formatters.get(decimals);
  if (!f) {
    f = new Intl.NumberFormat('fr-CH', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    formatters.set(decimals, f);
  }
  return f
    .format(v)
    .replace(/[’']/g, NNBSP);
}

/**
 * The DOM text layer above the 3D. One block per step; elements inside reveal per beat.
 */
export class Overlay implements DirectorListener {
  private block: HTMLElement | null = null;
  private blockStep: StepDef | null = null;
  private progress: HTMLElement;
  private chapterTag: HTMLElement;
  private timers: gsap.core.Tween[] = [];
  /** Blocks of earlier steps still fading out. */
  private leaving = new Set<HTMLElement>();
  /** A theme switch waiting for the old block to fade out (see onBeat). */
  private pendingTheme: (() => void) | null = null;

  constructor(private root: HTMLElement, private totalSteps: number) {
    this.progress = document.createElement('div');
    this.progress.className = 'progress';
    this.progress.innerHTML = '<i></i>';
    this.chapterTag = document.createElement('div');
    this.chapterTag.className = 'chapter-tag';
    root.append(this.progress, this.chapterTag);
  }

  onBeat(beat: Beat | null, prev: Beat | null, mode: 'play' | 'snap'): void {
    this.timers.forEach((t) => t.kill());
    this.timers = [];
    // A theme switch cut short by a quick press lands now.
    this.pendingTheme?.();

    // progress bar + chapter tag
    const stepN = beat?.step.n ?? 0;
    (this.progress.firstElementChild as HTMLElement).style.transform = `scaleX(${stepN / this.totalSteps})`;
    const ch = beat ? CHAPTERS.find((c) => c.n === beat.step.chapter) : null;
    const theme = beat ? (beat.step.theme ?? beat.step.world) : 'none';
    const chapter = String(beat?.step.chapter ?? -1);

    const sameStep = !!beat && this.blockStep === beat.step && !!this.block;
    const fadeOut = beat ? (mode === 'snap' ? 0.2 : 0.45) : mode === 'snap' ? 0.3 : 0.6;
    const hadBlock = !!this.block;
    if (!sameStep) this.clearBlock(fadeOut);
    const block = beat && !sameStep ? this.createBlock(beat.step) : this.block;
    if (beat && !sameStep) {
      this.block = block;
      this.blockStep = beat.step;
    }

    // Every block's look (typeface, layout) hangs on the root's data-theme. Switching it while the
    // old block fades out restyles that block for its last frames (the 4.2 → 5 typeface flash), so
    // a new theme waits until the old block is gone, and the new block shows only then.
    const themeAt = hadBlock && !sameStep && this.root.dataset.theme !== theme ? fadeOut : 0;
    const applyTheme = () => {
      this.root.dataset.theme = theme;
      this.root.dataset.chapter = chapter;
      this.chapterTag.textContent = ch && ch.n > 0 ? ch.title : '';
      if (block && !sameStep) gsap.set(block, { autoAlpha: 1 });
    };
    if (themeAt > 0) {
      const switchTheme = () => {
        this.pendingTheme = null;
        this.leaving.forEach((old) => {
          gsap.killTweensOf(old);
          old.remove();
        });
        this.leaving.clear();
        applyTheme();
      };
      this.pendingTheme = switchTheme;
      this.timers.push(gsap.delayedCall(themeAt, switchTheme) as unknown as gsap.core.Tween);
    } else {
      applyTheme();
    }

    if (!beat || !block) return;

    // When does this beat's text start?
    let base = 0;
    if (!sameStep && mode === 'play') {
      const crossing = !prev || prev.step.world !== beat.step.world;
      base =
        beat.step.textDelay ??
        (crossing && prev ? (beat.step.transitionDuration ?? 1.2) * 0.6 : 0.35);
    }

    // The first text never starts before the new theme is on.
    base = Math.max(base, themeAt);

    for (const el of this.units(block)) {
      const b = this.beatOf(el, block);
      // Lists that unfold over beats (timeline, cycle, process, rules) highlight the newest item.
      el.classList.toggle('is-past', b < beat.inStep);
      el.classList.remove('is-current');
      if (b > beat.inStep) {
        this.hide(el);
      } else if (mode === 'snap' || b < beat.inStep || (sameStep && !el.dataset.b && b === 0)) {
        this.showNow(el);
      } else {
        const first = b === 0 && !sameStep;
        this.reveal(el, (first ? base : 0) + Number(el.dataset.delay ?? 0));
      }
    }
    // Highlight: in a list, the current beat's last item (play mode moves it along as items appear).
    const current = this.units(block).filter(
      (el) => el.dataset.b !== undefined && Number(el.dataset.b) === beat.inStep && el.tagName === 'LI',
    );
    {
      const last = current.reduce<HTMLElement | null>(
        (m, el) => (!m || Number(el.dataset.delay ?? 0) >= Number(m.dataset.delay ?? 0) ? el : m),
        null,
      );
      if (mode === 'snap') last?.classList.add('is-current');
      else
        for (const el of current) {
          const delay = Number(el.dataset.delay ?? 0) + (beat.inStep === 0 && !sameStep ? base : 0);
          this.timers.push(
            gsap.delayedCall(delay, () => {
              el.parentElement?.querySelectorAll('.is-current').forEach((x) => x.classList.remove('is-current'));
              el.classList.add('is-current');
            }) as unknown as gsap.core.Tween,
          );
        }
    }
  }

  /** Elements that appear on their own: those with data-b or data-delay, and the block's direct children. */
  private units(block: HTMLElement): HTMLElement[] {
    const set = new Set<HTMLElement>();
    for (const c of Array.from(block.children) as HTMLElement[]) set.add(c);
    block.querySelectorAll<HTMLElement>('[data-b], [data-delay]').forEach((e) => set.add(e));
    return [...set];
  }

  /** The beat an element belongs to: its own data-b, else its nearest ancestor's, else 0. */
  private beatOf(el: HTMLElement, block: HTMLElement): number {
    for (let e: HTMLElement | null = el; e && e !== block; e = e.parentElement) {
      if (e.dataset.b) return Number(e.dataset.b);
    }
    return 0;
  }

  private createBlock(step: StepDef): HTMLElement {
    const el = document.createElement('section');
    el.className = `block layout-${step.layout} step-${step.key ?? step.n}`;
    el.innerHTML = step.html;
    frenchSpaces(el);
    // Everything starts hidden; onBeat reveals.
    for (const c of this.units(el)) gsap.set(c, { autoAlpha: 0 });
    gsap.set(el, { autoAlpha: 0 });
    this.root.append(el);
    return el;
  }

  private clearBlock(duration: number): void {
    const old = this.block;
    this.block = null;
    this.blockStep = null;
    if (!old) return;
    this.leaving.add(old);
    gsap.to(old, {
      autoAlpha: 0,
      y: -8,
      filter: 'blur(6px)',
      duration,
      ease: 'power2.in',
      onComplete: () => {
        this.leaving.delete(old);
        old.remove();
      },
    });
  }

  private hide(el: HTMLElement): void {
    gsap.killTweensOf(el);
    gsap.set(el, { autoAlpha: 0 });
  }

  private showNow(el: HTMLElement): void {
    gsap.killTweensOf(el);
    gsap.set(el, { autoAlpha: 1, y: 0, filter: 'none' });
    for (const c of this.countsIn(el)) this.setCount(c, 1);
  }

  private reveal(el: HTMLElement, delay: number): void {
    gsap.killTweensOf(el);
    const counts = this.countsIn(el);
    counts.forEach((c) => this.setCount(c, 0));
    const tw = gsap.fromTo(
      el,
      { autoAlpha: 0, y: 14, filter: 'blur(8px)' },
      {
        autoAlpha: 1,
        y: 0,
        filter: 'blur(0px)',
        duration: 0.9,
        delay,
        ease: 'power3.out',
        onComplete: () => gsap.set(el, { filter: 'none' }),
      },
    );
    this.timers.push(tw);
    for (const c of counts) {
      const proxy = { p: 0 };
      this.timers.push(
        gsap.to(proxy, {
          p: 1,
          duration: 1.8,
          delay: delay + 0.15,
          ease: 'power3.out',
          onUpdate: () => this.setCount(c, proxy.p),
        }),
      );
    }
  }

  /** Count-ups owned by this unit (not by a nested unit with its own timing). */
  private countsIn(el: HTMLElement): HTMLElement[] {
    const list = Array.from(el.querySelectorAll<HTMLElement>('[data-count]')).filter((c) => {
      for (let e = c.parentElement; e && e !== el; e = e.parentElement) {
        if (e.dataset.b || e.dataset.delay) return false;
      }
      return !(c !== el && (c.dataset.b || c.dataset.delay));
    });
    if (el.dataset.count) list.unshift(el);
    return list;
  }

  private setCount(el: HTMLElement, p: number): void {
    const to = Number(el.dataset.count);
    const dec = Number(el.dataset.decimals ?? 0);
    el.textContent = formatCount(to * p, dec);
  }
}

