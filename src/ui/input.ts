import type { Director } from '../core/director';
import { CHAPTERS } from '../deck';

export interface InputHooks {
  toggleTag(): void;
  toggleNotes(): void;
  toggleStats(): void;
  toggleMenu(): void;
  /** Returns true when the key was consumed by an open menu. */
  menuKey?(e: KeyboardEvent): boolean;
}

/** Keyboard (and presentation clicker) control. */
export function bindInput(director: Director, hooks: InputHooks): void {
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (hooks.menuKey?.(e)) {
      e.preventDefault();
      return;
    }
    switch (e.key) {
      case ' ':
      case 'ArrowRight':
      case 'ArrowDown':
      case 'PageDown':
      case 'Enter':
        e.preventDefault();
        if (!e.repeat) director.next();
        return;
      case 'ArrowLeft':
      case 'ArrowUp':
      case 'PageUp':
      case 'Backspace':
        e.preventDefault();
        director.prev();
        return;
      case 'Home':
        director.jumpToBeat(-1);
        return;
      case 'End':
        director.jumpToBeat(director.beats.length - 1);
        return;
      case 'f':
      case 'F':
        if (document.fullscreenElement) document.exitFullscreen();
        else document.documentElement.requestFullscreen().catch(() => {});
        return;
      case 'r':
      case 'R':
        hooks.toggleTag();
        return;
      case 'n':
      case 'N':
        hooks.toggleNotes();
        return;
      case 'd':
      case 'D':
        hooks.toggleStats();
        return;
      case 'g':
      case 'G':
        hooks.toggleMenu();
        return;
    }
    // 1–5: jump to chapter (1 = prologue + act I)
    if (/^[1-5]$/.test(e.key)) {
      const n = Number(e.key);
      const ch = CHAPTERS.find((c) => c.n === n);
      director.jumpToStep(n === 1 ? 1 : (ch?.firstStep ?? 1));
    }
  });
  // A click advances too (some clickers send mouse clicks).
  window.addEventListener('click', () => director.next());
  window.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    director.prev();
  });
}
