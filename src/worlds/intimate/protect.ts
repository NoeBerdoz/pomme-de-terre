import * as THREE from 'three';
import type { AssetLibrary } from '../../core/assets';
import { ALERT, NITROGEN, specimenRandom } from '../forensic/specimen';
import { Molecules } from '../lab/molecules';
import { lifeBag, type LifeBag } from './lifebag';

/**
 * Step 17, « Protéger son paquet »: the warm answer to the bag that burst in 14.4. Astra's life bag
 * in its protected pose (orchestration/reports/astra-assets3.md), bag units (~0.22 × 0.32).
 *
 * - rule 1 (`air`): the bag re-forms, and nitrogen flows back into the three free slots (Mer, Sam, Dim).
 * - rule 2 (`film`): a light runs over the film, which swells; oxygen keeps bouncing off it.
 * - rule 3: the bag steps back for the living-room photo (photo.ts); its small « Nous deux »
 *   polaroid is not used any more.
 */

const smooth = THREE.MathUtils.smoothstep;
const lerp = THREE.MathUtils.lerp;
const HEIGHT = 0.323;
/** The free slots, right of their short blue tabs (bag units, front of the planner). */
const SLOTS = [
  { y: -0.0256, x0: -0.02, x1: 0.06 },
  { y: -0.0805, x0: -0.02, x1: 0.06 },
  { y: -0.0988, x0: -0.02, x1: 0.06 },
];

export class ProtectedBag extends THREE.Group {
  readonly state = {
    present: 0,
    reveal: 0,
    air: 0,
    film: 0,
    sheen: 0,
  };
  private readonly body = new THREE.Group();
  private readonly life: LifeBag | null;
  private readonly inflow = new Molecules(12, NITROGEN);
  private readonly oxygen = new Molecules(9, ALERT);
  private readonly pairs: { node: THREE.Object3D; rest: THREE.Vector3; scale: THREE.Vector3; phase: number }[] = [];
  private windows: THREE.Mesh[] = [];
  private readonly v = new THREE.Vector3();
  private readonly arrivals = (() => {
    const random = specimenRandom(1717);
    return Array.from({ length: 12 }, (_, i) => {
      const slot = SLOTS[i % 3];
      const angle = random() * Math.PI * 2;
      return {
        from: new THREE.Vector3(Math.cos(angle) * 0.26, Math.sin(angle) * 0.22 + 0.04, 0.05 + random() * 0.1),
        to: new THREE.Vector3(lerp(slot.x0, slot.x1, (Math.floor(i / 3) + 0.5) / 4), slot.y + (random() - 0.5) * 0.004, 0.02),
        delay: i * 0.035 + random() * 0.1,
        phase: random() * Math.PI * 2,
        size: 0.0026 + random() * 0.0012,
        rate: 0.5 + random() * 0.5,
      };
    });
  })();
  private readonly knocks = (() => {
    const random = specimenRandom(2323);
    return Array.from({ length: 9 }, (_, i) => {
      const side = i % 3;
      // Approach from the left, the right and above; bounce off the film, never through it.
      const dir = side === 0 ? new THREE.Vector3(-1, (random() - 0.5) * 0.6, 0.25)
        : side === 1 ? new THREE.Vector3(1, (random() - 0.5) * 0.6, 0.25)
          : new THREE.Vector3((random() - 0.5) * 0.5, 1, 0.2);
      dir.normalize();
      const hit = side === 2
        ? new THREE.Vector3((random() - 0.5) * 0.16, 0.168, 0.0)
        : new THREE.Vector3(side === 0 ? -0.114 : 0.114, (random() - 0.5) * 0.24, 0.0);
      return { dir, hit, offset: random(), rate: 0.16 + random() * 0.08, size: 0.0028 + random() * 0.0012, phase: random() * 6.28 };
    });
  })();

  constructor(assets: AssetLibrary) {
    super();
    this.life = lifeBag(assets);
    const life = this.life;
    if (life) {
      this.body.add(life.root);
      life.part('packed_week').visible = false;
      this.windows = ['film_window_left', 'film_window_right'].map((n) => life.part(n) as THREE.Mesh);
      for (let i = 1; i <= 5; i++) {
        const node = life.part(`nitrogen_0${i}`);
        this.pairs.push({ node, rest: node.position.clone(), scale: node.scale.clone(), phase: i * 1.7 });
      }
      life.part('souvenir_pivot').visible = false;
    }
    this.body.add(this.inflow, this.oxygen);
    this.add(this.body);
  }

  update(time: number): void {
    const st = this.state;
    this.visible = st.present > 0.001;
    if (!this.visible) return;
    this.body.updateMatrixWorld(true);
    const life = this.life;
    if (life) {
      const front = lerp(-HEIGHT / 2 - 0.02, HEIGHT / 2 + 0.03, st.reveal);
      this.v.set(0, front, 0);
      this.body.localToWorld(this.v);
      life.look.uRevealY.value = this.v.y;
      life.look.uRevealOn.value = st.reveal < 0.999 ? 1 : 0;
      life.look.uDim.value = 0.55 + 0.45 * st.present;
      life.look.uTime.value = time;
      // Rule 2: one bright pass over the film, then a slow shimmer that keeps coming back.
      const pass = st.sheen < 0.999 ? st.sheen : (time * 0.09) % 1;
      this.v.set(lerp(-0.2, 0.2, pass), 0, 0);
      this.body.localToWorld(this.v);
      life.look.uSheenX.value = this.v.x;
      life.look.uSheen.value = st.sheen < 0.999 ? Math.sin(Math.PI * st.sheen) * 1.6 : st.film * 0.35;
      const breathe = 0.5 + 0.5 * Math.sin(time * 0.9);
      for (const w of this.windows) {
        if (w.morphTargetInfluences) w.morphTargetInfluences.fill(st.air * 0.25 * breathe + st.film * (0.55 + 0.2 * breathe));
      }
      for (const p of this.pairs) {
        const s = smooth(st.air, 0.25, 0.85);
        p.node.scale.copy(p.scale).multiplyScalar(Math.max(s, 1e-4));
        p.node.position.set(
          p.rest.x + Math.sin(time * 0.7 + p.phase) * 0.006 * s,
          p.rest.y + Math.sin(time * 0.9 + p.phase * 2) * 0.003 * s,
          p.rest.z,
        );
      }
    }

    this.inflow.begin(1.05);
    for (const a of this.arrivals) {
      const p = smooth(st.air, a.delay, a.delay + 0.55);
      if (p <= 0) continue;
      const f = time * a.rate + a.phase;
      this.v.copy(a.from).lerp(a.to, p);
      this.v.z += Math.sin(Math.PI * p) * 0.04;
      this.inflow.addMolecule({
        x: this.v.x + Math.sin(f) * 0.005 * p,
        y: this.v.y + Math.cos(f * 0.8) * 0.003 * p,
        z: this.v.z,
        yaw: f * 0.7,
        roll: f,
        size: a.size * smooth(p, 0, 0.3),
      });
    }
    this.inflow.end();

    this.oxygen.begin(0.8);
    if (st.film > 0.01) {
      for (const k of this.knocks) {
        const f = (time * k.rate + k.offset) % 1;
        // 0 → 0.5 coming in, 0.5 → 1 thrown back: |2f - 1| is the distance to the film.
        const reach = Math.pow(Math.abs(2 * f - 1), 1.3) * 0.16 + 0.006;
        const fade = smooth(f, 0, 0.12) * (1 - smooth(f, 0.85, 1));
        this.v.copy(k.hit).addScaledVector(k.dir, reach);
        this.oxygen.addMolecule({
          x: this.v.x, y: this.v.y, z: this.v.z,
          yaw: time + k.phase, roll: time * 0.7 + k.phase,
          size: k.size * fade * smooth(st.film, 0, 0.6),
        });
      }
    }
    this.oxygen.end();
  }
}
