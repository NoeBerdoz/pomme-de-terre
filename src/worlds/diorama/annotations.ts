import * as THREE from 'three';

const SVG = 'http://www.w3.org/2000/svg';
const labelledEye = 'eye_01';

function svg<K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string> = {}) {
  const element = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
  return element;
}

/**
 * One screen-space callout: a ring that lands on a 3D point, a leader line and a DOM label.
 * Drawn in SVG over the canvas so strokes stay thick and crisp on a TV at 3–4 m.
 * Offsets are in units of 1/900 of the viewport height, so the layout scales with the screen.
 */
class Callout {
  readonly group = svg('g');
  private readonly halo = svg('circle', { class: 'halo' });
  private readonly ring = svg('circle', { class: 'ring' });
  private readonly pulse = svg('circle', { class: 'pulse' });
  private readonly leaderHalo = svg('polyline', { class: 'halo' });
  private readonly leader = svg('polyline', { class: 'leader' });
  private readonly tip = svg('circle', { class: 'tip' });
  readonly label = document.createElement('span');

  constructor(
    text: string,
    private readonly radius: number,
    private readonly offset: [number, number],
    private readonly elbow: number,
  ) {
    this.group.append(this.leaderHalo, this.halo, this.pulse, this.ring, this.leader, this.tip);
    this.label.className = 'diorama-callout';
    this.label.textContent = text;
    this.hide();
  }

  hide(): void {
    if (this.group.style.display !== 'none') this.group.style.display = 'none';
    if (!this.label.hidden) this.label.hidden = true;
  }

  /** `x`, `y` in CSS pixels; `reveal` 0–1 draws ring, then leader, then label. */
  draw(x: number, y: number, unit: number, reveal: number, time: number): void {
    if (reveal <= 0) {
      this.hide();
      return;
    }
    if (this.group.style.display === 'none') this.group.style.display = '';
    const ringIn = THREE.MathUtils.smoothstep(reveal, 0, 0.35);
    const lineIn = THREE.MathUtils.smoothstep(reveal, 0.2, 0.7);
    const labelIn = THREE.MathUtils.smoothstep(reveal, 0.55, 0.95);
    const r = this.radius * unit * (0.6 + 0.4 * ringIn);
    for (const circle of [this.halo, this.ring]) {
      circle.setAttribute('cx', x.toFixed(1));
      circle.setAttribute('cy', y.toFixed(1));
      circle.setAttribute('r', r.toFixed(1));
    }
    this.ring.style.opacity = this.halo.style.opacity = String(ringIn);
    // A slow breathing pulse keeps the eye findable without flicker.
    const beat = (time * 0.55) % 1;
    this.pulse.setAttribute('cx', x.toFixed(1));
    this.pulse.setAttribute('cy', y.toFixed(1));
    this.pulse.setAttribute('r', (r * (1 + 0.75 * beat)).toFixed(1));
    this.pulse.style.opacity = String(ringIn * 0.7 * (1 - beat) * (1 - beat));

    // Leader: from the ring edge, a slanted run to the elbow, then straight down to the label.
    const [ox, oy] = this.offset;
    const endX = x + ox * unit;
    const endY = y + oy * unit;
    const elbowX = endX;
    const elbowY = endY - this.elbow * unit;
    const dx = elbowX - x;
    const dy = elbowY - y;
    const length = Math.hypot(dx, dy) || 1;
    const startX = x + dx / length * r;
    const startY = y + dy / length * r;
    const run1 = Math.max(0, length - r);
    const total = run1 + this.elbow * unit;
    const drawn = total * lineIn;
    let points = `${startX.toFixed(1)},${startY.toFixed(1)} `;
    if (drawn <= run1) {
      const k = drawn / (run1 || 1);
      points += `${(startX + (elbowX - startX) * k).toFixed(1)},${(startY + (elbowY - startY) * k).toFixed(1)}`;
    } else {
      points += `${elbowX.toFixed(1)},${elbowY.toFixed(1)} ${endX.toFixed(1)},${(elbowY + drawn - run1).toFixed(1)}`;
    }
    this.leader.setAttribute('points', points);
    this.leaderHalo.setAttribute('points', points);
    this.leader.style.opacity = this.leaderHalo.style.opacity = String(Math.min(1, lineIn * 3));
    this.tip.setAttribute('cx', endX.toFixed(1));
    this.tip.setAttribute('cy', endY.toFixed(1));
    this.tip.setAttribute('r', (3.4 * unit).toFixed(1));
    this.tip.style.opacity = String(labelIn);

    if (labelIn > 0) {
      if (this.label.hidden) this.label.hidden = false;
      this.label.style.left = `${endX.toFixed(1)}px`;
      this.label.style.top = `${endY.toFixed(1)}px`;
      this.label.style.opacity = String(labelIn);
    } else if (!this.label.hidden) {
      this.label.hidden = true;
    }
  }
}

export class EyeAnnotations {
  private readonly eye?: THREE.Object3D;
  private readonly layer = svg('svg', { class: 'diorama-callouts', 'aria-hidden': 'true' });
  private readonly eyeCallout = new Callout('« œil » = un bourgeon', 21, [-30, 222], 96);
  private readonly berryCallout = new Callout('baies toxiques', 34, [92, 124], 40);
  private readonly projected = new THREE.Vector3();
  private readonly world = new THREE.Vector3();
  private readonly heroCenter = new THREE.Vector3();
  private readonly toCamera = new THREE.Vector3();
  private readonly surfaceNormal = new THREE.Vector3();
  private width = 1600;
  private height = 900;

  constructor(private readonly hero: THREE.Object3D, overlay: HTMLElement | null) {
    this.eye = hero.getObjectByName(labelledEye);
    this.layer.append(this.eyeCallout.group, this.berryCallout.group);
    overlay?.append(this.layer, this.eyeCallout.label, this.berryCallout.label);
    this.hideLabel();
  }

  /** CSS pixel size of the overlay (same box as the canvas). */
  setSize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.layer.setAttribute('viewBox', `0 0 ${width} ${height}`);
  }

  hideLabel(): void {
    this.eyeCallout.hide();
    this.berryCallout.hide();
    if (this.layer.style.display !== 'none') this.layer.style.display = 'none';
  }

  private toScreen(point: THREE.Vector3, camera: THREE.Camera): [number, number] {
    const { x, y } = this.projected.copy(point).project(camera);
    return [(x + 1) * 0.5 * this.width, (1 - y) * 0.5 * this.height];
  }

  update(
    camera: THREE.PerspectiveCamera,
    reveal: number,
    show: boolean,
    time: number,
    berryMarker?: THREE.Object3D,
    fruit = 0,
  ): void {
    if (!show || (reveal <= 0 && fruit <= 0)) {
      this.hideLabel();
      return;
    }
    if (this.layer.style.display === 'none') this.layer.style.display = '';
    const unit = this.height / 900;

    if (this.eye) {
      this.eye.getWorldPosition(this.world);
      this.hero.getWorldPosition(this.heroCenter);
      this.surfaceNormal.subVectors(this.world, this.heroCenter).normalize();
      this.toCamera.subVectors(camera.position, this.world).normalize();
      // Fade out rather than pop if the eye ever turns away from the lens.
      const facing = THREE.MathUtils.smoothstep(this.surfaceNormal.dot(this.toCamera), 0.05, 0.25);
      const [x, y] = this.toScreen(this.world, camera);
      this.eyeCallout.draw(x, y, unit, reveal * facing, time);
    }

    if (berryMarker && fruit > 0) {
      berryMarker.getWorldPosition(this.world);
      const [x, y] = this.toScreen(this.world, camera);
      this.berryCallout.draw(x, y, unit, fruit, time + 0.4);
    } else {
      this.berryCallout.hide();
    }
  }
}
