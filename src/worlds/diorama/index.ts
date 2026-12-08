import * as THREE from 'three';
import { ToneMappingEffect, ToneMappingMode } from 'postprocessing';
import { World } from '../../core/world';
import type { WorldContext } from '../../core/types';
import { centre, chip, deepClone, potato } from '../../shared/props';
import { EyeAnnotations } from './annotations';
import { SummitFlag } from './flag';
import { DioramaLens, forestLight, sunMotes } from './atmosphere';
import { botanicalCanopy, germinationMarks, growingPlant, seasonMarks } from './growth';
import { dissolvable } from './dissolve';
import { swissGlobe } from './globe';
import { summitBeam } from './summit';
import '../../styles/worlds/diorama.css';

const dishPlacements = [
  { name: 'rosti', quarter: 1 },
  { name: 'raclette', quarter: 0 },
  { name: 'gratin', quarter: 2 },
  { name: 'frites', quarter: 3 },
];
// The hero's settled pose in s5, where the summit flag is planted.
const summitPose = { pitch: 0.12, yaw: 0.3, roll: 0.15 };
const orbitWidth = 0.36;
// Bridge 3 → 4: the globe stands where the soil cut was, right of the text column.
const globeCentre = new THREE.Vector3(0.02, 0.12, 0);
const globeRadius = 0.31;
const globeFraming = { x: -0.3, y: 0.3, z: 1.72, aimX: -0.3, aimY: 0.14, aimZ: 0 };
const globeCamera = new THREE.Vector3(globeFraming.x, globeFraming.y, globeFraming.z);

/** The globe's land mask (public/textures/globe_land.png); null if missing, the globe then improvises. */
async function landTexture(): Promise<THREE.Texture | null> {
  try {
    return await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/globe_land.png`);
  } catch {
    return null;
  }
}
const sunSummer = new THREE.Color('#ffce82');
const sunWinter = new THREE.Color('#bcd0ef');
const sunAutumn = new THREE.Color('#ffad5c');
const skySummer = new THREE.Color('#d2d9af');
const skyWinter = new THREE.Color('#b9c9e2');
const orbitHeight = 0.33;

function carouselTrace() {
  const points: THREE.Vector3[] = [];
  for (let i = 0; i < 96; i++) {
    for (const step of [i, i + (i % 4 === 0 ? 0.68 : 0.23)]) {
      const angle = step * Math.PI / 48;
      points.push(new THREE.Vector3(Math.cos(angle) * orbitWidth, Math.sin(angle) * orbitHeight, -0.09));
    }
  }
  const material = new THREE.LineBasicMaterial({
    color: '#d0a463', transparent: true, opacity: 0, depthWrite: false,
  });
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  return new THREE.LineSegments(geometry, material);
}

export class DioramaWorld extends World {
  readonly id = 'diorama' as const;
  private readonly lens = new DioramaLens();
  private readonly forest = forestLight();
  private readonly framing = {
    x: -0.05, y: 1.24, z: 1.63,
    aimX: 0, aimY: 0.94, aimZ: 0,
  };
  private readonly shot = {
    stage: 0, cut: 0, annotate: 0, fruit: 0, depth: 0, curtain: 0, ember: 0, carousel: 0,
    // Bridge 3 → 4: the soil cut burns away, the globe forms, the light turns sepia.
    dissolve: 0, sepia: 0, night: 0,
    // Bridge 5 → 6: the dishes and the potato recede, a golden chip in a beam, a red glow rises.
    recede: 0, chipIn: 0, beam: 0, red: 0,
  };
  private readonly potatoPose = { x: 0, y: 1.09, z: 0, size: 6.1, yaw: -0.78, pitch: 0.16, roll: -0.47 };
  private readonly carousel = new THREE.Group();
  private readonly cut = new THREE.Group();
  private readonly trace = carouselTrace();
  private readonly heroMaterial: THREE.MeshStandardMaterial[] = [];
  private readonly dishReveals: { model: THREE.Object3D; reveal: number; quarter: number }[] = [];
  private hero!: THREE.Object3D;
  private notes!: EyeAnnotations;
  private motes!: ReturnType<typeof sunMotes>;
  private plant?: ReturnType<typeof growingPlant>;
  private botanicalPlant?: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private berryMarker?: THREE.Object3D;
  private emberLight!: THREE.PointLight;
  private flag?: SummitFlag;
  private readonly dissolveAmount = { value: 0 };
  private sky!: THREE.HemisphereLight;
  private sun!: THREE.DirectionalLight;
  private rim!: THREE.DirectionalLight;
  private reflected!: THREE.PointLight;
  private globe!: ReturnType<typeof swissGlobe>;
  private summit!: ReturnType<typeof summitBeam>;
  /** Step 3's light, one look per season: 0 = summer daylight (also s1, s2 and s5's light). */
  private readonly weather = { winter: 0, autumn: 0 };

  async build(ctx: WorldContext): Promise<void> {
    this.camera.near = 0.012;
    this.camera.far = 20;
    this.camera.updateProjectionMatrix();
    this.scene.environment = ctx.env.room;
    this.scene.environmentIntensity = 0.2;
    this.scene.add(this.forest.mesh, this.cut, this.carousel);

    const sky = new THREE.HemisphereLight('#d2d9af', '#b66943', 0.39);
    const sun = new THREE.DirectionalLight('#ffce82', 3.25);
    this.sky = sky;
    this.sun = sun;
    sun.position.set(-3.8, 3.4, 1.65);
    const rim = new THREE.DirectionalLight('#ffb955', 2.7);
    rim.position.set(1.2, 3.3, -2.75);
    const reflected = new THREE.PointLight('#ecc18a', 0.75, 1.65, 2);
    reflected.position.set(0.28, -0.11, 0.65);
    this.emberLight = new THREE.PointLight('#ff541e', 0, 2, 2);
    this.emberLight.position.set(-0.36, 0.78, 0.39);
    this.scene.add(sky, sun, rim, reflected, this.emberLight);
    this.rim = rim;
    this.reflected = reflected;

    this.hero = potato(ctx.assets);
    this.hero.traverse((object) => {
      if (object instanceof THREE.Mesh && object.material instanceof THREE.MeshStandardMaterial) {
        object.material.emissive.set('#e9410c');
        object.material.emissiveMap = object.material.map;
        object.material.emissiveIntensity = 0;
        this.heroMaterial.push(object.material);
      }
    });
    this.notes = new EyeAnnotations(this.hero, document.getElementById('overlay'));
    this.motes = sunMotes(ctx.renderer.getPixelRatio());
    this.scene.add(this.hero, this.motes.mesh);

    const soil = ctx.assets.get('soil_block')?.scene;
    if (soil) this.cut.add(deepClone(soil));
    const plant = ctx.assets.get('potato_plant')?.scene;
    if (plant) {
      this.plant = growingPlant(plant);
      this.cut.add(this.plant.mesh);

      this.botanicalPlant = botanicalCanopy(plant);
      // Rooted below the frame edge so it reads as a plant growing behind the hero, not floating.
      this.botanicalPlant.scale.setScalar(1.75);
      this.botanicalPlant.position.set(0.14, 0.08, -1.17);
      this.botanicalPlant.material.transparent = true;
      this.botanicalPlant.material.color.setScalar(0.62); // a background plant: darker than the hero
      this.botanicalPlant.rotation.y = -0.2;
      const berries = plant.children.filter((part) => part.name.startsWith('berry_'));
      if (berries.length) {
        const marker = new THREE.Object3D();
        berries.forEach((part) => marker.position.add(part.position));
        marker.position.divideScalar(berries.length);
        marker.position.y -= 0.009; // The modeled pivots sit just above the berries.
        this.botanicalPlant.add(marker);
        this.berryMarker = marker;
      }
      this.scene.add(this.botanicalPlant);
    }

    const flag = ctx.assets.get('swiss_flag_pick')?.scene;
    if (flag) {
      const { pitch, yaw, roll } = summitPose;
      this.flag = new SummitFlag(flag, this.hero, new THREE.Euler(pitch, yaw, roll));
    }

    // Bridge 3 → 4: the cut dissolves from its heart; the globe forms where it stood.
    dissolvable(this.cut, this.dissolveAmount, new THREE.Vector3(0, -0.08, 0));
    this.globe = swissGlobe(await landTexture());
    this.globe.group.position.copy(globeCentre);
    this.globe.group.scale.setScalar(globeRadius);
    this.globe.group.lookAt(globeCamera);
    this.globe.group.visible = false;
    this.scene.add(this.globe.group);

    // Bridge 5 → 6: one golden chip in a solemn beam.
    const hero = centre(chip(ctx.assets, 'chip_plain'));
    hero.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if (material instanceof THREE.MeshPhysicalMaterial) material.transmission = 0;
        if (material instanceof THREE.MeshStandardMaterial) {
          // Golden, as if it glowed a little from within.
          material.color.multiply(new THREE.Color(1.0, 0.84, 0.5));
          material.emissive.set('#9a5a0c');
          material.emissiveMap = material.map;
          material.emissiveIntensity = 0.4;
        }
      }
    });
    this.summit = summitBeam(hero);
    this.scene.add(this.summit.group);

    this.carousel.add(this.trace);
    const dishes = ctx.assets.get('dishes')?.scene;
    for (const { name, quarter } of dishPlacements) {
      const source = dishes?.getObjectByName(name);
      if (!source) continue;
      const model = deepClone(source);
      model.position.set(0, 0, 0);
      this.carousel.add(model);
      this.dishReveals.push({ model, reveal: 0, quarter });
    }
    this.buildTimeline();
  }

  private buildTimeline(): void {
    const { framing, shot, potatoPose, weather } = this;
    this.beat('s1', (tl, t0) => {
      tl.to(framing, { y: 1.29, z: 1.53, aimY: 0.969, duration: 3.9, ease: 'sine.out' }, t0);
      tl.to(potatoPose, { yaw: -0.12, pitch: 0.11, roll: -0.26, duration: 4.6, ease: 'sine.inOut' }, t0);
    });

    this.beat('s2', (tl, t0) => {
      tl.to(framing, {
        x: 0.21, y: 1.17, z: 1.43, aimX: 0.04, aimY: 1.02,
        duration: 3.15, ease: 'power2.inOut',
      }, t0);
      tl.to(potatoPose, {
        x: 0.5, y: 1.08, size: 5.8, yaw: 0.19, roll: -0.13,
        duration: 2.65, ease: 'power2.inOut',
      }, t0);
      tl.to(shot, { depth: 1, duration: 1.05, ease: 'power2.inOut' }, t0 + 0.12);
      tl.to(shot, { annotate: 1, duration: 1.65, ease: 'sine.inOut' }, t0 + 1.25);
      tl.to(shot, { fruit: 1, depth: 0.46, duration: 0.65, ease: 'sine.inOut' }, t0 + 2.48);
    });

    // Step 3: one beat per growth phase, each settling on its own state of the soil cut.
    const plant = this.plant;
    this.beat('s3-dormance', (tl, t0) => {
      // Down through the turf into the cut: winter, the mother potato asleep, first germs at its eyes.
      tl.to(shot, { annotate: 0, fruit: 0, depth: 0, duration: 0.42, ease: 'sine.in' }, t0);
      tl.to(framing, { x: 0.14, y: 0.52, aimX: 0, aimY: -0.07, z: 1.31, duration: 1.05, ease: 'power2.in' }, t0);
      tl.to(shot, { curtain: 1, duration: 0.54, ease: 'power2.in' }, t0 + 0.37);
      tl.set(shot, { stage: 1 }, t0 + 0.86);
      tl.set(weather, { winter: 1 }, t0 + 0.86);
      tl.to(shot, { cut: 1, duration: 0.62 }, t0 + 0.71);
      tl.to(shot, { curtain: 0, duration: 0.66, ease: 'power2.out' }, t0 + 0.92);
      tl.to(framing, { y: 0.125, z: 1.39, aimY: 0.018, duration: 1.4, ease: 'power2.out' }, t0 + 1.05);
      tl.to(framing, { x: 0.07, y: 0.03, z: 0.98, aimY: -0.07, duration: 2.4, ease: 'sine.inOut' }, t0 + 2.45);
      if (plant) {
        tl.to(plant.germination, {
          value: germinationMarks.dormanceEnd, duration: 3.2, ease: 'sine.inOut',
        }, t0 + 1.4);
      }
    });

    this.beat('s3-levee', (tl, t0) => {
      // Spring: the soil warms, the mother feeds the shoots up through the turf and the first roots.
      tl.to(weather, { winter: 0, duration: 2.2, ease: 'sine.inOut' }, t0);
      tl.to(framing, { x: 0.1, y: 0.12, z: 1.3, aimY: 0.03, duration: 2.8, ease: 'sine.inOut' }, t0);
      if (plant) {
        tl.to(plant.germination, {
          value: germinationMarks.leveeEnd, duration: 3.1, ease: 'sine.inOut',
        }, t0);
      }
    });

    this.beat('s3-floraison', (tl, t0) => {
      // Early summer: the full plant, in flower. The camera backs off and sets the plant right of
      // the Floraison column, so its flowers stay under and beside the text, never in it.
      tl.to(framing, {
        x: -0.24, y: 0.58, z: 2.35, aimX: -0.17, aimY: 0.36,
        duration: 2.6, ease: 'power2.inOut',
      }, t0);
      if (plant) {
        tl.to(plant.season, { value: seasonMarks.floraisonEnd, duration: 3.6, ease: 'sine.inOut' }, t0 + 0.1);
      }
    });

    this.beat('s3-tuberisation', (tl, t0) => {
      // High summer: below ground the stolon tips swell into new potatoes, the mother shrivels.
      // The camera moves in on the cut, plant left of the Tubérisation column; the swelling tips glow.
      tl.to(framing, {
        x: 0.04, y: 0.52, z: 1.98, aimX: 0.1, aimY: 0.23,
        duration: 2.8, ease: 'power2.inOut',
      }, t0);
      if (plant) {
        tl.to(plant.season, {
          value: seasonMarks.tuberisationEnd, duration: 3.9, ease: 'sine.inOut',
        }, t0);
        tl.to(plant.tuberGlow, { value: 1, duration: 1.4, ease: 'sine.inOut' }, t0 + 0.6);
      }
    });

    this.beat('s3-recolte', (tl, t0) => {
      // Autumn: the foliage withers, two new potatoes are lifted onto the banks, ready.
      tl.to(weather, { autumn: 1, duration: 2.0, ease: 'sine.inOut' }, t0);
      tl.to(framing, {
        x: 0.0, y: 0.3, z: 1.95, aimX: 0.05, aimY: 0.16,
        duration: 2.6, ease: 'sine.inOut',
      }, t0);
      if (plant) {
        tl.to(plant.tuberGlow, { value: 0, duration: 1.2, ease: 'sine.inOut' }, t0 + 0.3);
        tl.to(plant.season, { value: seasonMarks.end, duration: 2.6, ease: 'sine.inOut' }, t0);
      }
    });

    // Bridge 3 → 4 « Et quel est le rapport avec la Suisse ? »: the cut burns away from its heart
    // into gold sparks, a globe forms in its place, turns from the Andes to the Alps while a gold
    // arc joins them, and the light drifts to sepia for the film-burn into 1590.
    const globe = this.globe;
    this.beat('bridge-suisse', (tl, t0) => {
      tl.to(weather, { autumn: 0, duration: 2.0, ease: 'sine.inOut' }, t0);
      tl.to(shot, { night: 1, duration: 2.6, ease: 'sine.inOut' }, t0 + 0.2);
      tl.to(shot, { dissolve: 1, duration: 1.9, ease: 'power1.in' }, t0 + 0.1);
      tl.to(framing, { ...globeFraming, duration: 3.0, ease: 'power2.inOut' }, t0 + 0.3);
      tl.to(globe.form, { value: 1, duration: 1.7, ease: 'sine.out' }, t0 + 1.0);
      tl.to(globe.andesGlow, { value: 1, duration: 0.7, ease: 'sine.out' }, t0 + 2.0);
      tl.to(globe.state, { turn: 1, duration: 4.4, ease: 'sine.inOut' }, t0 + 2.3);
      tl.to(globe.progress, { value: 1, duration: 3.3, ease: 'sine.inOut' }, t0 + 3.0);
      tl.to(globe.alpsGlow, { value: 1, duration: 0.6, ease: 'sine.out' }, t0 + 6.1);
      tl.to(globe.andesGlow, { value: 0.45, duration: 1.2, ease: 'sine.inOut' }, t0 + 6.1);
      tl.to(shot, { sepia: 0.85, duration: 1.6, ease: 'sine.inOut' }, t0 + 6.6);
    });

    this.beat('s5', (tl, t0) => {
      const arrival = t0 + 0.01;
      tl.set(shot, { stage: 2, cut: 0, dissolve: 0, sepia: 0, night: 0 }, arrival);
      tl.set(weather, { winter: 0, autumn: 0 }, arrival);
      tl.set(globe.form, { value: 0 }, arrival);
      tl.set(globe.progress, { value: 0 }, arrival);
      tl.set(globe.andesGlow, { value: 0 }, arrival);
      tl.set(globe.alpsGlow, { value: 0 }, arrival);
      tl.set(globe.state, { turn: 0 }, arrival);
      tl.set(framing, { x: -0.14, y: 1.13, z: 1.77, aimX: -0.02, aimY: 1.03 }, arrival);
      tl.set(potatoPose, { x: -0.41, y: 1.02, size: 3.6, yaw: -0.61, pitch: 0.12, roll: -0.23 }, arrival);
      tl.to(framing, { x: 0.01, y: 1.09, z: 1.74, duration: 4.8, ease: 'power2.out' }, arrival);
      tl.to(potatoPose, { yaw: summitPose.yaw, roll: summitPose.roll, duration: 5.45, ease: 'sine.out' }, arrival);
      tl.to(shot, { carousel: 1, duration: 4.9, ease: 'power2.out' }, arrival + 0.24);
      this.dishReveals.forEach((dish, i) => {
        tl.to(dish, { reveal: 1, duration: 0.85, ease: 'back.out(1.55)' }, arrival + 0.63 + i * 0.45);
      });
      tl.to(shot, { ember: 1, duration: 1.65, ease: 'sine.inOut' }, arrival + 3.85);
      if (this.flag) {
        // The summit flag: dropped from above once the dishes are out, a thunk, a quiver, then it flies.
        const plant = arrival + 3.05;
        tl.set(this.flag.drop, { value: 0 }, arrival);
        tl.set(this.flag.thunk, { value: 0 }, arrival);
        tl.to(this.flag.drop, { value: 1, duration: 0.42, ease: 'power3.in' }, plant);
        tl.to(this.flag.thunk, { value: 1, duration: 1.5, ease: 'none' }, plant + 0.42);
      }
    });

    // Bridge 5 → 6 « Parmi toutes ses formes… il y a un sommet. »: the dishes and the potato recede
    // into the dark; a single golden chip comes down into a solemn shaft of light; a deep red rises.
    this.beat('bridge-sommet', (tl, t0) => {
      tl.to(shot, { recede: 1, duration: 2.4, ease: 'power2.inOut' }, t0);
      tl.to(shot, { ember: 0, duration: 1.2, ease: 'sine.inOut' }, t0);
      tl.to(shot, { night: 1, duration: 2.6, ease: 'sine.inOut' }, t0 + 0.2);
      tl.to(potatoPose, { x: 0.05, y: 0.9, z: -2.6, size: 1.2, duration: 2.6, ease: 'power2.in' }, t0);
      tl.to(framing, { x: 0.14, y: 1.1, z: 1.86, aimX: 0.02, aimY: 1.06, duration: 6.5, ease: 'sine.inOut' }, t0);
      tl.to(shot, { beam: 1, duration: 2.2, ease: 'sine.inOut' }, t0 + 1.4);
      tl.to(shot, { chipIn: 1, duration: 2.6, ease: 'power2.out' }, t0 + 2.0);
      tl.to(shot, { red: 1, duration: 2.0, ease: 'sine.in' }, t0 + 5.0);
    });
  }

  createEffects() {
    return [this.lens, new ToneMappingEffect({ mode: ToneMappingMode.AGX })];
  }

  override resize(width: number, height: number): void {
    // World receives drawing-buffer pixels. Composer.setSize takes CSS pixels.
    const dpr = this.ctx.renderer.getPixelRatio();
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.composer?.setSize(Math.round(width / dpr), Math.round(height / dpr), false);
    this.target.setSize(width, height);
    this.onResize(width, height);
  }

  onResize(width: number, height: number): void {
    this.forest.uniforms.aspect.value = width / height;
    const dpr = this.ctx.renderer.getPixelRatio();
    this.motes.uniforms.pixelRatio.value = dpr;
    this.notes.setSize(width / dpr, height / dpr);
  }

  onBeat(id: string): void {
    if (id !== 's2') this.notes.hideLabel();
  }

  onHide(): void {
    this.notes.hideLabel();
  }

  update(_dt: number, time: number): void {
    const { framing, shot, potatoPose } = this;
    this.camera.position.set(framing.x, framing.y, framing.z);
    this.camera.lookAt(framing.aimX, framing.aimY, framing.aimZ);
    this.camera.updateMatrixWorld();

    // Seasons in step 3: a cold, low winter light; amber autumn.
    const { winter, autumn } = this.weather;
    this.sun.color.copy(sunSummer).lerp(sunWinter, winter).lerp(sunAutumn, autumn);
    this.sun.intensity = 3.25 * (1 - 0.34 * winter) * (1 - 0.1 * autumn);
    this.sky.color.copy(skySummer).lerp(skyWinter, winter);
    this.sky.intensity = 0.39 * (1 + 0.25 * winter);

    // The bridges: lights sink with the night, the cut burns, sepia and red in the lens.
    const dark = 1 - 0.9 * shot.night;
    this.sun.intensity *= dark;
    this.sky.intensity *= dark;
    this.rim.intensity = 2.7 * dark;
    this.reflected.intensity = 0.75 * dark;
    this.forest.uniforms.night.value = shot.night;
    this.dissolveAmount.value = shot.dissolve;
    this.lens.sepia.value = shot.sepia;
    this.lens.redRise.value = shot.red;
    this.globe.group.visible = this.globe.form.value > 0.001;
    if (this.globe.group.visible) this.globe.update(time);
    this.summit.update(time, shot.chipIn, shot.beam, shot.red, this.ctx.renderer.getPixelRatio());

    this.forest.uniforms.winter.value = winter;
    this.forest.uniforms.autumn.value = autumn;
    this.forest.uniforms.forestTime.value = time;
    this.forest.uniforms.cut.value = shot.cut;
    this.forest.uniforms.ember.value = shot.ember;
    this.lens.focus.value = shot.depth;
    this.lens.passingSoil.value = shot.curtain;
    this.motes.uniforms.time.value = time;
    this.motes.uniforms.density.value = (1 - 0.52 * shot.cut) * (1 - 0.75 * shot.night);
    this.cut.visible = shot.stage === 1 && shot.dissolve < 1;

    this.hero.visible = shot.stage !== 1 && shot.recede < 0.98;
    const squash = this.flag?.update(time, shot.stage === 2) ?? 0;
    this.hero.position.set(potatoPose.x, potatoPose.y + 0.017 * Math.sin(time * 0.85) - 0.012 * squash, potatoPose.z);
    this.hero.rotation.set(
      potatoPose.pitch + 0.059 * Math.sin(time * 0.44),
      potatoPose.yaw + 0.119 * Math.sin(time * 0.39),
      potatoPose.roll + 0.039 * Math.cos(time * 0.57),
    );
    this.hero.scale.setScalar(potatoPose.size);
    if (this.botanicalPlant) {
      const presence = THREE.MathUtils.smoothstep(shot.depth, 0.04, 0.5);
      this.botanicalPlant.visible = presence > 0;
      this.botanicalPlant.material.opacity = presence;
      this.botanicalPlant.rotation.z = 0.026 * Math.sin(time * 0.95);
    }
    this.notes.update(this.camera, shot.annotate, this.currentBeat === 's2', time, this.berryMarker, shot.fruit);
    if (this.plant) this.plant.time.value = time;

    const ember = shot.ember * (0.89 + 0.11 * Math.sin(time * 1.4));
    this.emberLight.intensity = ember * 1.07;
    for (const material of this.heroMaterial) material.emissiveIntensity = ember * 0.55;

    this.carousel.visible = shot.stage === 2 && shot.recede < 0.98;
    if (this.carousel.visible) {
      this.carousel.position.set(potatoPose.x, potatoPose.y, 0);
      this.trace.material.opacity = shot.carousel * 0.28 * (1 - shot.recede);
      this.carousel.scale.setScalar(1 - 0.75 * shot.recede);
      this.dishReveals.forEach(({ model, reveal, quarter }) => {
        const phase = 0.72 + quarter * Math.PI / 2 - (1 - shot.carousel) * 1.85 + 0.10 * Math.sin(time * 0.48);
        model.visible = reveal > 0;
        model.position.set(
          Math.cos(phase) * orbitWidth * (0.64 + 0.36 * reveal),
          Math.sin(phase) * orbitHeight * (0.64 + 0.36 * reveal),
          0.022 + 0.113 * Math.sin(phase + 0.27),
        );
        model.rotation.set(0.98 + Math.cos(phase) * 0.13, -0.21 * Math.cos(phase), 0.1 * Math.sin(phase + 0.3));
        model.scale.setScalar(reveal * 1.23);
      });
    }
  }
}
