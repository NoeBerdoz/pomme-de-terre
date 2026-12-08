import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AssetLibrary } from '../../core/assets';
import { chip } from '../../shared/props';
import { specimenRandom } from '../forensic/specimen';

/**
 * 14.4: the overbooked week bursts into golden chip shards and crumbs, a mirror of the step-12
 * crash. Everything is analytic in `uClock` (seconds of simulated time), so any seek is exact.
 * Coordinates are bag units, impact on the top seal.
 */

const IMPACT = new THREE.Vector3(0, 0.165, 0);
/** Centres of the packed rows of life_bag (Lun … Dim). */
const ROWS = [0.044, 0.02, -0.004, -0.028, -0.052, -0.076, -0.104];

const flight = /* glsl */ `
  uniform float uClock, uGravity;
  float travel(float t) { return (1.0 - exp(-t * 1.55)) / 1.55; }
  vec3 ballistic(vec3 start, vec3 velocity, float t) {
    vec3 p = start + velocity * travel(t);
    p.y -= uGravity * t * t;
    return p;
  }
`;

export function shards(assets: AssetLibrary) {
  const source = chip(assets, 'chip_shards');
  source.updateMatrixWorld(true);
  const pieces: THREE.Mesh[] = [];
  source.traverse((o) => { if (o instanceof THREE.Mesh) pieces.push(o); });
  const random = specimenRandom(5821);
  const parts: THREE.BufferGeometry[] = [];
  const groups = 5;
  for (let g = 0; g < groups; g++) {
    const rotation = new THREE.Euler(random() * 6.3, random() * 6.3, random() * 6.3);
    const row = Math.floor(g * 7 / groups);
    const offset = new THREE.Vector3(-0.055 + random() * 0.12, ROWS[row] + (random() - 0.5) * 0.02, 0.01 + random() * 0.02);
    const scale = 0.42 + random() * 0.18;
    for (const piece of pieces) {
      const geo = piece.geometry.index ? piece.geometry.toNonIndexed() : piece.geometry.clone();
      geo.deleteAttribute('uv');
      geo.scale(scale, scale, scale);
      geo.rotateX(rotation.x).rotateY(rotation.y).rotateZ(rotation.z);
      const centre = piece.getWorldPosition(new THREE.Vector3()).multiplyScalar(scale * 2.2)
        .applyEuler(rotation).add(offset);
      const away = centre.clone().sub(IMPACT);
      away.z = 0;
      away.normalize();
      const speed = 0.10 + Math.pow(random(), 0.7) * 0.34;
      const velocity = new THREE.Vector3(
        away.x * speed + (random() - 0.5) * 0.10,
        away.y * speed * 0.55 + (random() - 0.35) * 0.12,
        (random() - 0.3) * 0.32,
      );
      const spin = (random() - 0.5) * 9;
      const gold = 0.25 + random() * 0.75;
      const delay = random() * 0.05 + (0.165 - centre.y) * 0.25;
      const n = geo.attributes.position.count;
      const centres = new Float32Array(n * 3);
      const speeds = new Float32Array(n * 3);
      const settings = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        centres.set([centre.x, centre.y, centre.z], i * 3);
        speeds.set([velocity.x, velocity.y, velocity.z], i * 3);
        settings.set([spin, delay, gold], i * 3);
      }
      geo.setAttribute('aCentre', new THREE.BufferAttribute(centres, 3));
      geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 3));
      geo.setAttribute('aSettings', new THREE.BufferAttribute(settings, 3));
      parts.push(geo);
    }
  }
  const geometry = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  const material = new THREE.ShaderMaterial({
    uniforms: { uClock: { value: 0 }, uGravity: { value: 0.05 }, uLight: { value: 1 }, uHeat: { value: 0 } },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec3 aSpeed, aCentre, aSettings;
      varying vec3 vNormal;
      varying float vGold;
      ${flight}
      vec3 spin(vec3 p, float a) {
        vec3 axis = normalize(vec3(0.43, 0.79, 0.25));
        return p * cos(a) + cross(axis, p) * sin(a) + axis * dot(axis, p) * (1.0 - cos(a));
      }
      void main() {
        float t = max(0.0, uClock - aSettings.y);
        vec3 p = ballistic(aCentre, aSpeed, t);
        float angle = aSettings.x * travel(t);
        p += spin(position, angle);
        vNormal = normalize(normalMatrix * spin(normal, angle));
        vGold = aSettings.z;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uLight, uHeat;
      varying vec3 vNormal;
      varying float vGold;
      void main() {
        vec3 n = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
        float key = max(0.0, dot(n, normalize(vec3(-0.35, 0.70, 0.62))));
        float edge = pow(1.0 - abs(n.z), 2.0);
        vec3 col = mix(vec3(0.46, 0.15, 0.02), vec3(1.0, 0.66, 0.24), vGold);
        col = col * (0.26 + key * 1.10 + edge * 0.40) + vec3(1.0, 0.5, 0.15) * uHeat;
        gl_FragColor = vec4(col * uLight, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

export function crumbs(count = 760) {
  const random = specimenRandom(3307);
  const positions = new Float32Array(count * 3);
  const speeds = new Float32Array(count * 3);
  const details = new Float32Array(count * 3);
  const p = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    p.set(-0.085 + random() * 0.17, -0.13 + random() * 0.27, (random() - 0.5) * 0.03);
    const away = p.clone().sub(IMPACT).setZ(0).normalize();
    const speed = 0.05 + Math.pow(random(), 1.6) * 0.42;
    positions.set([p.x, p.y, p.z], i * 3);
    speeds.set([away.x * speed + (random() - 0.5) * 0.08, away.y * speed * 0.5 + (random() - 0.4) * 0.13,
      (random() - 0.4) * speed * 0.9], i * 3);
    details.set([random() * 0.12 + (0.165 - p.y) * 0.2, random(), random()], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 3));
  geometry.setAttribute('aDetail', new THREE.BufferAttribute(details, 3));
  const material = new THREE.ShaderMaterial({
    uniforms: { uClock: { value: 0 }, uGravity: { value: 0.035 }, uHeight: { value: 900 }, uLight: { value: 1 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aSpeed, aDetail;
      uniform float uHeight;
      varying vec2 vParticle;
      ${flight}
      void main() {
        float t = max(0.0, uClock - aDetail.x);
        vec3 p = ballistic(position, aSpeed, t);
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        float life = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(1.6, 3.6, t) * (0.55 + aDetail.z * 0.45));
        vParticle = vec2(aDetail.z, life);
        gl_Position = projectionMatrix * view;
        float unit = length(modelViewMatrix[0].xyz);
        gl_PointSize = clamp((0.0016 + pow(aDetail.y, 3.0) * 0.0042) * unit * uHeight * projectionMatrix[1][1] / (-2.0 * view.z), 1.0, 22.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uLight;
      varying vec2 vParticle;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float d = abs(q.x + q.y * (vParticle.x - 0.5)) + abs(q.y) * 0.78;
        float shape = 1.0 - smoothstep(0.17, 0.46, d);
        vec3 color = mix(vec3(0.62, 0.22, 0.04), vec3(1.55, 0.92, 0.36), vParticle.x);
        gl_FragColor = vec4(color, shape * vParticle.y * 0.75 * uLight);
      }
    `,
  });
  const cloud = new THREE.Points(geometry, material);
  cloud.frustumCulled = false;
  cloud.renderOrder = 6;
  return cloud;
}
