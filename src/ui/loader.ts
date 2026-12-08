/** Preload screen: a thin line that fills, then a quiet "ready" hint. */
export class Loader {
  private el: HTMLElement;
  private bar: HTMLElement;
  private label: HTMLElement;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'loader';
    this.el.innerHTML = `
      <div class="loader-title">La pomme de terre <em>et son industrie</em></div>
      <div class="loader-track"><i></i></div>
      <div class="loader-label">Préparation…</div>`;
    parent.append(this.el);
    this.bar = this.el.querySelector('i')!;
    this.label = this.el.querySelector('.loader-label')!;
  }

  set(label: string, p: number): void {
    this.label.textContent = label;
    this.bar.style.transform = `scaleX(${Math.max(0, Math.min(1, p))})`;
  }

  ready(): void {
    this.el.classList.add('is-ready');
    this.label.textContent = 'Prêt · Espace pour commencer · F plein écran';
  }

  /** Remove once the show starts. */
  hide(): void {
    this.el.classList.add('is-gone');
    setTimeout(() => this.el.remove(), 1200);
  }
}
