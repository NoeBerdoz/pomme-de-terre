import * as THREE from 'three';
import { deepClone } from '../../shared/props';

/**
 * The small Swiss flag on a pick (swiss_flag_pick.glb), planted on top of the hero potato in s5.
 * It is parented to the hero, so it follows every move and the hero's scale.
 * `drop` (0 above, 1 planted) and `thunk` (0–1 after impact) are tweened by the timeline;
 * the cloth wave is ambient, in the vertex shader.
 */
/** Strength of the cloth's red-only glow (fraction of its own colour). */
const redGlow = 0.12;

export class SummitFlag {
  readonly root = new THREE.Group();
  readonly drop = { value: 0 };
  readonly thunk = { value: 0 };
  private readonly pick = new THREE.Group();
  private readonly waveTime = { value: 0 };
  private readonly waveGain = { value: 0 };
  private readonly fall = 0.075;
  private breeze?: { influences: number[]; index: number };

  constructor(source: THREE.Object3D, hero: THREE.Object3D, heroPose: THREE.Euler) {
    const model = deepClone(source);
    const tip = model.getObjectByName('pick_tip') ?? model;
    tip.position.set(0, 0, 0);
    tip.rotation.set(0, 0, 0);
    this.pick.add(model);
    this.root.add(this.pick);

    let cloth: THREE.Mesh | undefined;
    model.traverse((object) => {
      if (object instanceof THREE.Mesh && /cloth|flag/i.test(object.name)) cloth = object;
      if (object instanceof THREE.Mesh) object.castShadow = false;
    });
    if (cloth) {
      this.waveCloth(cloth);
      const index = cloth.morphTargetDictionary?.Breeze;
      if (index !== undefined && cloth.morphTargetInfluences) this.breeze = { influences: cloth.morphTargetInfluences, index };
    }

    // Summit point: the top of the potato in its s5 pose, nudged toward the camera so the pick is not hidden.
    let skin: THREE.Mesh | undefined;
    hero.traverse((object) => {
      if (!skin && object instanceof THREE.Mesh) skin = object;
    });
    const inverse = new THREE.Quaternion().setFromEuler(heroPose).invert();
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(inverse);
    const toCamera = new THREE.Vector3(0.05, 0.06, 1).normalize().applyQuaternion(inverse);
    const seek = up.clone().addScaledVector(toCamera, 0.38).normalize();
    const summit = new THREE.Vector3();
    const normal = new THREE.Vector3();
    if (skin) {
      const position = skin.geometry.attributes.position;
      const normals = skin.geometry.attributes.normal;
      let best = -Infinity;
      const v = new THREE.Vector3();
      for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i);
        const score = v.dot(seek);
        if (score > best) {
          best = score;
          summit.copy(v);
          if (normals) normal.fromBufferAttribute(normals, i);
        }
      }
      skin.updateMatrix();
      summit.applyMatrix4(skin.matrix);
      normal.transformDirection(skin.matrix);
    }
    if (normal.lengthSq() === 0) normal.copy(up);

    // Stand mostly upright, leaning a little with the surface, cloth facing the lens.
    const axis = up.clone().lerp(normal, 0.3).normalize();
    const side = new THREE.Vector3().crossVectors(axis, toCamera).normalize();
    const front = new THREE.Vector3().crossVectors(side, axis).normalize();
    this.root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, axis, front));
    // Sink the tip a little into the flesh.
    this.root.position.copy(summit).addScaledVector(axis, -0.006);
    this.root.visible = false;
    hero.add(this.root);
  }

  private waveCloth(cloth: THREE.Mesh): void {
    const geometry = cloth.geometry;
    geometry.computeBoundingBox();
    const width = Math.max(1e-4, geometry.boundingBox?.max.x ?? 0.026);
    const wave = (source: THREE.Material) => {
      const material = source.clone();
      material.side = THREE.DoubleSide;
      material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, { waveTime: this.waveTime, waveGain: this.waveGain, waveWidth: { value: width } });
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `
            #include <common>
            uniform float waveTime, waveGain, waveWidth;
            float flagFree(float x) { return clamp(x / waveWidth, 0.0, 1.0); }
            float flagWave(vec3 p) {
              float u = flagFree(p.x);
              float k = 6.2831 / (waveWidth * 1.35);
              return waveGain * waveWidth * 0.15 * u * (sin(p.x * k - waveTime * 3.1) + 0.35 * sin(p.x * k * 1.9 + p.y * 90.0 - waveTime * 4.7));
            }
          `)
          .replace('#include <beginnormal_vertex>', `
            #include <beginnormal_vertex>
            {
              float e = waveWidth * 0.02;
              float slope = (flagWave(position + vec3(e, 0.0, 0.0)) - flagWave(position - vec3(e, 0.0, 0.0))) / (2.0 * e);
              objectNormal = normalize(objectNormal + vec3(-slope, 0.0, 0.0) * sign(objectNormal.z + 1e-4));
            }
          `)
          .replace('#include <begin_vertex>', `
            #include <begin_vertex>
            transformed.z += flagWave(position);
            transformed.x -= abs(flagWave(position)) * 0.25;
          `);
        // Swiss red under the warm s5 light. Lit at full strength, the red is so bright that AgX
        // tone mapping turns it salmon; so the red texels (masked by colour, the white cross is
        // untouched) are darkened and purified, plus a small red-only glow from their own colour.
        shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
          #include <emissivemap_fragment>
          {
            vec3 cloth = diffuseColor.rgb;
            float red = smoothstep(0.08, 0.3, cloth.r - max(cloth.g, cloth.b));
            totalEmissiveRadiance += vec3(cloth.r, 0.0, cloth.b * 0.15) * red * ${redGlow.toFixed(2)};
            diffuseColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.12, 0.12), red);
          }
        `);
      };
      material.customProgramCacheKey = () => 'diorama-flag-cloth';
      return material;
    };
    cloth.material = Array.isArray(cloth.material) ? cloth.material.map(wave) : wave(cloth.material);
  }

  update(time: number, visible: boolean): number {
    const { drop, thunk } = this;
    this.root.visible = visible && drop.value > 0;
    if (!this.root.visible) return 0;
    // Falls along its own axis, then quivers on impact (a damped wobble driven by `thunk`).
    this.pick.position.set(0, (1 - drop.value) * this.fall, 0);
    const settle = thunk.value;
    const wobble = Math.sin(settle * Math.PI * 5) * (1 - settle) * (1 - settle) * 0.22;
    this.pick.rotation.set(wobble * 0.35, 0, wobble);
    this.waveTime.value = time;
    const unfurl = Math.min(1, settle * 1.6);
    this.waveGain.value = 0.55 + 0.45 * unfurl + 0.15 * Math.sin(time * 0.6);
    // The model's Breeze morph opens the cloth once planted, then breathes slowly.
    if (this.breeze) {
      this.breeze.influences[this.breeze.index] = unfurl * unfurl * (3 - 2 * unfurl) * (0.7 + 0.3 * Math.sin(time * 0.45));
    }
    // Impact squash for the potato: strongest right at the hit, gone after ~0.3 of the settle.
    return settle > 0 ? Math.max(0, 1 - settle * 3.5) : 0;
  }
}
