import * as THREE from 'three';
import { BloomEffect, KernelSize, ToneMappingEffect, ToneMappingMode } from 'postprocessing';
import { World } from '../../core/world';
import type { WorldContext } from '../../core/types';
import { ALERT, FILL_Y, NITROGEN, chipPile, preparePackedChips, scanBag, specimenLook, specimenRandom } from '../forensic/specimen';
import { Molecules, gasSeeds } from './molecules';
import { CrashTest } from './crash';
import { FilmSection } from './film';
import '../../styles/worlds/lab.css';

function backdrop() {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 1.25), new THREE.ShaderMaterial({
    uniforms: { uSplit: { value: 0 }, uMacro: { value: 0 }, uTime: { value: 0 } },
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vPosition;
      void main() {
        vPosition = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uSplit, uMacro, uTime;
      varying vec2 vPosition;
      float bulb(vec2 p, vec2 stretch) {
        p *= stretch;
        return exp(-dot(p, p));
      }
      void main() {
        vec2 p = vPosition;
        vec3 navy = vec3(0.002, 0.005, 0.011);
        vec3 blue = vec3(0.009, 0.061, 0.109);
        vec3 warm = vec3(0.088, 0.034, 0.029);
        float lens = bulb(p - vec2(0.018, -0.082), vec2(4.2, 4.5));
        float edge = sin(length((p - vec2(0.018, -0.06)) * vec2(3.6, 4.4)) * 18.0 - uTime * 0.22);
        vec3 microscopy = blue * lens * (0.66 + edge * 0.055);
        vec3 test = mix(warm * bulb(p - vec2(-0.25, -0.072), vec2(5.7, 4.4)),
          blue * bulb(p - vec2(0.25, -0.072), vec2(5.7, 4.4)), smoothstep(-0.13, 0.13, p.x));
        float line = exp(-abs(p.x) * 990.0) * exp(-pow((p.y + 0.066) * 5.4, 4.0));
        test += vec3(0.09, 0.22, 0.29) * line * 0.62;
        vec3 macro = blue * bulb(p - vec2(-0.30, 0.020), vec2(4.8, 3.65)) * 0.82;
        float fade = 1.0 - smoothstep(0.11, 0.34, p.y) * 0.63;
        gl_FragColor = vec4(navy + mix(mix(microscopy, test, uSplit), macro, uMacro) * fade, 1.0);
      }
    `,
  }));
  mesh.position.z = -0.26;
  return mesh;
}

function motes() {
  const random = specimenRandom(71);
  const position = [], details = [];
  for (let i = 0; i < 185; i++) {
    position.push((random() - 0.5) * 0.98, (random() - 0.59) * 0.53, random() * 0.23 - 0.17);
    details.push(random(), random(), random());
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geo.setAttribute('aDetail', new THREE.Float32BufferAttribute(details, 3));
  return new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uHeight: { value: 900 }, uLevel: { value: 1 } },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uTime, uHeight;
      attribute vec3 aDetail;
      varying vec3 vDetail;
      void main() {
        float f = uTime * (0.18 + aDetail.y * 0.31) + aDetail.x * 6.2832;
        vec3 p = position + vec3(cos(f) * 0.041, sin(f * 0.76) * 0.032, sin(f) * 0.020);
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        vDetail = vec3(aDetail.x, sin(f * 1.3) * 0.5 + 0.5, exp(-abs(p.x) * 3.0));
        gl_Position = projectionMatrix * view;
        gl_PointSize = (1.0 + aDetail.z * aDetail.z * 7.0) * (uHeight / 900.0) * 0.67 / -view.z;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uLevel;
      varying vec3 vDetail;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float core = exp(-d * d * 33.0) * (1.0 - smoothstep(0.34, 0.5, d));
        vec3 col = mix(vec3(0.18, 0.63, 0.97), vec3(0.98, 0.65, 0.25), step(0.78, vDetail.x));
        gl_FragColor = vec4(col, core * (0.10 + vDetail.y * 0.44) * vDetail.z * uLevel);
      }
    `,
  }));
}

function lensReticle(): THREE.LineSegments {
  const points: number[] = [];
  for (const radius of [0.169, 0.188]) {
    for (let i = 0; i < 140; i++) {
      if (radius > 0.18 && i % 35 < 8) continue;
      const a = i / 140 * Math.PI * 2;
      const b = (i + 1) / 140 * Math.PI * 2;
      points.push(radius * Math.cos(a), radius * Math.sin(a), 0, radius * Math.cos(b), radius * Math.sin(b), 0);
    }
  }
  for (let i = 0; i < 48; i++) {
    const angle = i / 48 * Math.PI * 2;
    const inner = i % 6 === 0 ? 0.178 : 0.183;
    points.push(inner * Math.cos(angle), inner * Math.sin(angle), 0, 0.189 * Math.cos(angle), 0.189 * Math.sin(angle), 0);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const reticle = new THREE.LineSegments(geometry,
    new THREE.LineBasicMaterial({ color: '#3988a9', opacity: 0.46, transparent: true, depthWrite: false }));
  reticle.position.z = -0.076;
  return reticle;
}

export class LabWorld extends World {
  readonly id = 'lab' as const;
  private filmLegend = document.createElement('ul');
  private state = { entry: 0, gas: 0, crash: 0, macro: 0 };
  private eye = new THREE.Vector3(0, 0.048, 0.77);
  private microscope = new THREE.Group();
  private glassLook = specimenLook();
  private oxygen = new Molecules(15, ALERT);
  private nitrogen = new Molecules(25, NITROGEN);
  private o2Seeds = gasSeeds(15, 391);
  private n2Seeds = gasSeeds(25, 319);
  private stage = backdrop();
  private flecks = motes();
  private crash!: CrashTest;
  private film = new FilmSection();

  async build(ctx: WorldContext): Promise<void> {
    const variants = await preparePackedChips(ctx.assets);
    this.camera.fov = 34;
    this.camera.position.copy(this.eye);
    this.camera.lookAt(0, -0.007, 0);
    this.scene.environment = ctx.env.room;
    this.scene.environmentIntensity = 0.82;
    const key = new THREE.DirectionalLight('#c0efff', 2.7);
    key.position.set(-1.4, 2.0, 3.0);
    this.scene.add(key, new THREE.HemisphereLight('#a7dafa', '#353e51', 1.1));

    const glass = new THREE.Group();
    glass.rotation.set(0.05, -0.26, -0.055);
    glass.add(scanBag(ctx.assets, this.glassLook, NITROGEN, true), chipPile(variants, this.glassLook, false, false),
      this.oxygen, this.nitrogen);
    this.microscope.add(lensReticle(), glass);
    this.crash = new CrashTest(ctx, variants);
    this.scene.add(this.stage, this.flecks, this.microscope, this.crash, this.film);

    this.filmLegend.className = 'film-legend';
    this.filmLegend.setAttribute('aria-label', 'Flux de particules');
    this.filmLegend.innerHTML = `
      <li><i class="film-key molecule" aria-hidden="true"></i>N₂ dedans</li>
      <li><i class="film-key molecule oxygen" aria-hidden="true"></i>O₂ /
        <i class="film-key moisture" aria-hidden="true"></i>humidité dehors</li>
    `;
    document.getElementById('overlay')?.append(this.filmLegend);

    this.beat('s12-n2', (tl, at) => {
      tl.to(this.state, { entry: 1, duration: 1.45, ease: 'power2.out' }, at + 0.18);
      tl.to(this.state, { gas: 1, duration: 3.09, ease: 'sine.inOut' }, at + 1.23);
    });
    this.beat('s12-crash', (tl, at) => {
      // The set slides in; the drop loop itself runs on its own clock (see CrashTest, onBeat).
      tl.to(this.state, { crash: 1, duration: 1.15, ease: 'power2.inOut' }, at);
    }, 1.6);
  }

  update(dt: number, time: number): void {
    const { entry, gas, crash, macro } = this.state;
    const fit = Math.min(1, this.camera.aspect / (16 / 9));
    const height = this.ctx.size.height;
    this.stage.material.uniforms.uSplit.value = crash;
    this.stage.material.uniforms.uMacro.value = macro;
    this.stage.material.uniforms.uTime.value = time;
    this.flecks.material.uniforms.uTime.value = time;
    this.flecks.material.uniforms.uHeight.value = height;
    this.flecks.material.uniforms.uLevel.value = 0.85 - 0.60 * crash + 0.28 * macro;

    const microscope = (1 - crash) * entry;
    this.microscope.visible = microscope > 0.002;
    this.microscope.position.set(0.012 - crash * 0.23, -0.058 - (1 - entry) * 0.069, -crash * 0.27);
    this.microscope.scale.setScalar((0.72 + 0.17 * entry) * (1 - crash * 0.78) * fit);
    this.glassLook.light.value = 0.49 + microscope * 0.52;
    if (this.microscope.visible) this.updateGas(gas, time);
    const crashEntry = crash * (1 - THREE.MathUtils.smoothstep(macro, 0.0, 0.60));
    // Once s13 has faded the set out, the drop loop stops for good (s12-crash restarts it, see onBeat).
    if (crashEntry > 0.002) this.crash.tick(dt);
    else if (macro >= 0.6 && this.crash.isRunning) this.crash.restart(false);
    this.crash.update(crashEntry, time, this.camera.aspect, height);
    this.camera.position.copy(this.eye).add(this.crash.shake);
    this.film.update(THREE.MathUtils.smoothstep(macro, 0.31, 1), time, this.camera.aspect);
  }

  private updateGas(gas: number, time: number): void {
    this.oxygen.begin(0.86);
    this.o2Seeds.forEach((seed) => {
      const f = time * seed.rate + seed.phase;
      const drift = THREE.MathUtils.smoothstep(gas, 0.07 + seed.x, 0.67 + seed.x * 0.7);
      this.oxygen.addMolecule({
        x: seed.x - drift * (0.27 + seed.size * 15) + Math.sin(f * 1.17) * 0.008,
        y: FILL_Y + 0.025 + seed.y * 1.38 + drift * (0.023 - seed.y * 1.1) + Math.sin(f) * 0.008,
        z: seed.z + drift * 0.066,
        yaw: f,
        roll: f * 0.65,
        size: seed.size * 1.22 * (1 - THREE.MathUtils.smoothstep(drift, 0.56, 1)),
      });
    });
    this.oxygen.end();

    this.nitrogen.begin(1);
    this.n2Seeds.forEach((seed, i) => {
      const f = time * seed.rate + seed.phase;
      const local = THREE.MathUtils.smoothstep(gas, i * 0.021, 0.43 + i * 0.022);
      this.nitrogen.addMolecule({
        x: seed.x + (1 - local) * 0.105 + Math.sin(f * 0.89) * 0.007,
        y: FILL_Y + 0.016 + seed.y + Math.sin(f) * 0.008,
        z: seed.z + (1 - local) * 0.025,
        yaw: f * 0.62,
        roll: f * 0.84,
        size: seed.size * local * (1.11 + Math.sin(f) * 0.1),
      });
    });
    this.nitrogen.end();
  }

  onBeat(id: string): void {
    // Reaching the crash beat (forward, back or by a jump) starts the loop from its first bag; s13
    // lets it run on while the set fades; any other beat clears it.
    if (id === 's12-crash') this.crash.restart(true);
    else if (id !== 's13') this.crash.restart(false);
    const overlay = document.getElementById('overlay');
    overlay?.classList.toggle('lab-crash', id === 's12-crash');
    overlay?.classList.toggle('lab-film', id === 's13');
  }

  onHide(): void {
    this.crash.restart(false);
  }

  createEffects() {
    return [
      new BloomEffect({ mipmapBlur: false, resolutionScale: 0.25, kernelSize: KernelSize.SMALL, luminanceThreshold: 0.62, intensity: 0.56 }),
      new ToneMappingEffect({ mode: ToneMappingMode.AGX }),
    ];
  }
}
