import '../../styles/devtools.css';
import type { Director } from '../../core/director';
import type { Engine } from '../../core/engine';
import type { Beat, StepDef } from '../../core/types';
import { CHAPTERS, STEPS } from '../../deck';
import type { InputHooks } from '../input';

const TOTAL_STEPS = STEPS.length;
/** Milliseconds of mouse inactivity before the cursor hides. */
const CURSOR_IDLE_MS = 2000;
/** The perf meter refreshes 4× per second, and only while it is on screen. */
const STATS_HZ = 4;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

/** The step's copy, tags stripped, cut to its first 40 characters. */
function stepLabel(step: StepDef): string {
  const scratch = document.createElement('div');
  scratch.innerHTML = step.html;
  scratch.querySelectorAll('*').forEach((n) => n.append(' '));
  const text = (scratch.textContent ?? '').replace(/\s+/g, ' ').trim();
  return text.length > 40 ? `${text.slice(0, 40)}…` : text;
}

/** "12" for a one-beat step, "12.2" for the 2nd beat of a multi-beat step; null before the show. */
export function beatRef(beat: Beat | null): string | null {
  if (!beat) return null;
  return beat.step.beats.length > 1 ? `${beat.step.n}.${beat.inStep + 1}` : String(beat.step.n);
}

function compact(n: number): string {
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
  return String(Math.round(n));
}

/**
 * Presenter tools, all hidden by default:
 * - R: slide tag (top-right, "12.2" = step 12, its 2nd beat); the URL always follows it
 * - N: cue pill (the current step's `notes`, or the current beat's when notes is a list)
 * - D: performance meter (FPS, frame ms, pixel ratio, draw calls, triangles, current beat id)
 * - G: chapter / step menu (pick a step with arrows + Enter or a click; Esc closes)
 * - mouse cursor hides after 2 s without movement
 */
export function createDevtools(root: HTMLElement, director: Director, engine: Engine): InputHooks {
  let menuOpen = false;

  // ───────────────────────────────────────────── N · cue pill (bottom-left)
  const pill = el('div', 'dt-pill');
  const pillStep = el('span', 'dt-pill-step');
  const pillNotes = el('span', 'dt-pill-notes');
  pill.append(pillStep, pillNotes);

  function renderPill(beat: Beat | null): void {
    pillStep.textContent = `Étape ${beat?.step.n ?? 0}/${TOTAL_STEPS}`;
    pillNotes.textContent = beat
      ? (Array.isArray(beat.step.notes) ? beat.step.notes[beat.inStep] ?? '' : beat.step.notes)
      : 'Avant spectacle — Espace pour démarrer, G pour la liste des étapes.';
  }

  // ───────────────────────────────────────────── R · slide tag (top-right) + URL sync
  const tag = el('div', 'dt-tag');
  if (new URLSearchParams(location.search).has('tag')) tag.classList.add('is-on');

  function syncTag(beat: Beat | null): void {
    const ref = beatRef(beat);
    tag.textContent = ref ?? '0';
    const url = new URL(location.href);
    url.searchParams.delete('beat');
    if (ref) url.searchParams.set('step', ref);
    else url.searchParams.delete('step');
    if (tag.classList.contains('is-on')) url.searchParams.set('tag', '');
    else url.searchParams.delete('tag');
    // `?step=12.2&tag`: a bare `tag` reads better than `tag=`.
    history.replaceState(null, '', url.toString().replace(/([?&]tag)=(?=&|$)/, '$1'));
  }

  // ───────────────────────────────────────────── D · perf meter (top-right)
  const statsBox = el('div', 'dt-stats');
  const v = {} as Record<string, HTMLSpanElement>;
  for (const [key, label] of [
    ['fps', 'fps'],
    ['ms', 'frame'],
    ['dpr', 'pixel ratio'],
    ['calls', 'draw calls'],
    ['tris', 'triangles'],
    ['beat', 'beat'],
  ] as const) {
    const row = el('div', 'dt-stat');
    const value = el('span', 'dt-stat-value', '—');
    row.append(el('span', 'dt-stat-label', label), value);
    statsBox.append(row);
    v[key] = value;
  }

  let statsTimer = 0;
  function refreshStats(): void {
    const s = engine.stats;
    v.fps.textContent = s.fps.toFixed(0);
    v.ms.textContent = `${s.frameMs.toFixed(1)} ms`;
    v.dpr.textContent = `${s.dpr.toFixed(2)}×`;
    v.calls.textContent = String(s.drawCalls);
    v.tris.textContent = compact(s.triangles);
    v.beat.textContent = director.current?.id ?? '—';
  }

  // ───────────────────────────────────────────── G · step menu (centred)
  const menu = el('div', 'dt-menu');
  menu.append(el('div', 'dt-menu-title', 'Étapes'));
  const list = el('div', 'dt-menu-list');
  menu.append(list);
  menu.append(
    el('div', 'dt-menu-hint', '↑↓ étape · ⏎ y aller · Échap ou G fermer'),
  );

  /** Flat list of the selectable rows, in show order. */
  const rows: { step: StepDef; node: HTMLElement }[] = [];
  for (const chapter of CHAPTERS) {
    list.append(
      el('div', 'dt-menu-chapter', chapter.n === 0 ? chapter.title : `Acte ${chapter.title}`),
    );
    for (const step of STEPS.filter((s) => s.chapter === chapter.n)) {
      const row = el('div', 'dt-menu-row');
      row.append(el('span', 'dt-menu-n', String(step.n)), el('span', 'dt-menu-text', stepLabel(step)));
      row.addEventListener('click', (e) => {
        e.stopPropagation();
        selectRow(rows.findIndex((r) => r.node === row));
      });
      rows.push({ step, node: row });
      list.append(row);
    }
  }

  let highlight = 0;
  function setHighlight(i: number): void {
    highlight = Math.max(0, Math.min(i, rows.length - 1));
    rows.forEach((r, k) => r.node.classList.toggle('is-active', k === highlight));
    rows[highlight]?.node.scrollIntoView({ block: 'nearest' });
  }

  function selectRow(i: number): void {
    const step = rows[i]?.step;
    if (!step) return;
    const firstBeat = director.beats.find((b) => b.step === step);
    if (firstBeat) director.jumpToBeat(firstBeat.index);
    closeMenu();
  }

  function openMenu(): void {
    menuOpen = true;
    const current = director.current?.step.n ?? 1;
    setHighlight(Math.max(0, rows.findIndex((r) => r.step.n === current)));
    menu.classList.add('is-open');
  }

  function closeMenu(): void {
    menuOpen = false;
    menu.classList.remove('is-open');
  }

  // A click anywhere advances the show; clicks inside the menu must not leak out.
  menu.addEventListener('click', (e) => e.stopPropagation());

  root.append(pill, tag, statsBox, menu);

  // ───────────────────────────────────────────── Cursor idle
  let idleTimer = 0;
  function wakeCursor(): void {
    document.body.classList.remove('hide-cursor');
    clearTimeout(idleTimer);
    idleTimer = window.setTimeout(() => {
      if (!menuOpen) document.body.classList.add('hide-cursor');
    }, CURSOR_IDLE_MS);
  }
  window.addEventListener('mousemove', wakeCursor);
  wakeCursor();

  director.listen({
    onBeat: (beat) => {
      renderPill(beat);
      syncTag(beat);
    },
  });
  renderPill(director.current);
  tag.textContent = beatRef(director.current) ?? '0';

  return {
    toggleTag() {
      tag.classList.toggle('is-on');
      syncTag(director.current);
    },
    toggleNotes() {
      pill.classList.toggle('is-on');
    },
    toggleStats() {
      const on = statsBox.classList.toggle('is-on');
      clearInterval(statsTimer);
      if (on) {
        refreshStats();
        statsTimer = window.setInterval(refreshStats, 1000 / STATS_HZ);
      }
    },
    toggleMenu() {
      if (menuOpen) closeMenu();
      else openMenu();
    },
    menuKey(e) {
      if (!menuOpen) return false;
      switch (e.key) {
        case 'ArrowDown':
          setHighlight(highlight + 1);
          return true;
        case 'ArrowUp':
          setHighlight(highlight - 1);
          return true;
        case 'Enter':
          selectRow(highlight);
          return true;
        case ' ':
          selectRow(highlight);
          return true;
        case 'ArrowLeft':
        case 'ArrowRight':
        case 'PageUp':
        case 'PageDown':
        case 'Backspace':
        case 'Home':
        case 'End':
          return true;
        case 'Escape':
          closeMenu();
          return true;
        default:
          return false;
      }
    },
  };
}
