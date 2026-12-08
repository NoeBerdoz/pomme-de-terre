import * as THREE from 'three';

/*
 * The bridge from step 5 to step 6: once the dishes have receded into the dark, a single golden
 * chip descends into a solemn shaft of light; at the end a deep red rises behind it, arming the
 * red-beam transition into the Zweifel logo.
 */

export const chipRest = new THREE.Vector3(0.3, 1.02, 0.52);
const chipSize = 0.17;

function shaft() {
  const height = 2.6;
  const geometry = new THREE.CylinderGeometry(0.03, 0.2, height, 64, 1, true);
  geometry.translate(0, height / 2 - 0.36, 0);
  const uniforms = { strength: { value: 0 }, time: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying float facing;
      varying float height;
      varying vec3 vLocal;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * normal);
        facing = abs(dot(n, normalize(-view.xyz)));
        height = position.y;
        vLocal = position;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: /* glsl */ `
      uniform float strength, time;
      varying float facing;
      varying float height;
      varying vec3 vLocal;
      void main() {
        float core = pow(facing, 3.0);
        // The shaft ends just above the chip: it lands on it without veiling it.
        float fade = smoothstep(0.04, 0.26, height) * (1.0 - smoothstep(1.0, 2.2, height));
        float drift = 0.8 + 0.2 * sin(height * 7.0 - time * 0.9 + vLocal.x * 13.0);
        vec3 gold = vec3(1.0, 0.74, 0.38);
        gl_FragColor = vec4(gold * core * fade * drift * 0.26 * strength, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 3;
  return { mesh, uniforms };
}

function beamDust() {
  const count = 160;
  const positions: number[] = [];
  let seed = 911;
  const random = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    const a = random() * Math.PI * 2;
    const y = random() * 1.6 + 0.15;
    const r = Math.sqrt(random()) * (0.04 + 0.08 * (1 - y / 1.9));
    positions.push(Math.cos(a) * r, y, Math.sin(a) * r);
  }
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const uniforms = { strength: { value: 0 }, time: { value: 0 }, pixelRatio: { value: 1 } };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float time, pixelRatio;
      varying float twinkle;
      void main() {
        float phase = position.x * 41.0 + position.z * 29.0;
        vec3 p = position;
        p.y = mod(p.y - time * 0.035 + 0.3, 1.9) - 0.3;
        p.x += sin(time * 0.4 + phase) * 0.01;
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(2.6 / max(0.5, -view.z), 1.0, 5.0) * pixelRatio;
        twinkle = (0.5 + 0.5 * sin(time * 1.7 + phase)) * smoothstep(-0.3, 0.2, p.y) * (1.0 - smoothstep(1.2, 1.6, p.y));
      }`,
    fragmentShader: /* glsl */ `
      uniform float strength;
      varying float twinkle;
      void main() {
        vec2 q = gl_PointCoord * 2.0 - 1.0;
        float glow = exp(-dot(q, q) * 5.0);
        gl_FragColor = vec4(vec3(1.0, 0.8, 0.5) * glow * twinkle * strength * 0.8, 1.0);
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return { points, uniforms };
}

export function summitBeam(chip: THREE.Object3D) {
  const group = new THREE.Group();
  group.position.copy(chipRest);
  const holder = new THREE.Group();
  const size = new THREE.Box3().setFromObject(chip).getSize(new THREE.Vector3());
  chip.scale.multiplyScalar(chipSize / Math.max(size.x, size.y, size.z, 1e-4));
  holder.add(chip);
  const beam = shaft();
  const dust = beamDust();
  const key = new THREE.SpotLight('#ffc263', 0, 0, 0.32, 0.7, 2);
  key.position.set(0.05, 1.55, 0.25);
  key.target = holder;
  const kiss = new THREE.PointLight('#ffb35a', 0, 0.9, 2);
  kiss.position.set(-0.12, 0.08, 0.32);
  const rimLight = new THREE.PointLight('#ffcf8a', 0, 1.2, 2);
  rimLight.position.set(0.22, 0.2, -0.28);
  const red = new THREE.PointLight('#ff2a12', 0, 1.6, 2);
  red.position.set(0.05, -0.32, -0.32);
  group.add(beam.mesh, dust.points, holder, key, kiss, rimLight, red);
  group.visible = false;

  /** appear: the chip descends into place; light: the beam; glow: the red that rises. */
  function update(time: number, appear: number, light: number, glow: number, pixelRatio: number): void {
    group.visible = light > 0.001 || appear > 0.001;
    if (!group.visible) return;
    holder.visible = appear > 0.001;
    holder.position.set(0, 0.42 * (1 - appear) ** 2 + 0.012 * Math.sin(time * 0.9), 0);
    holder.rotation.set(0.62 + 0.05 * Math.sin(time * 0.6), -0.5 + 0.35 * Math.sin(time * 0.21) + (1 - appear) * 1.4, 0.22);
    holder.scale.setScalar(0.6 + 0.4 * appear);
    beam.uniforms.strength.value = light;
    beam.uniforms.time.value = time;
    dust.uniforms.strength.value = light;
    dust.uniforms.time.value = time;
    dust.uniforms.pixelRatio.value = pixelRatio;
    key.intensity = 2.2 * light * appear;
    kiss.intensity = 0.35 * light * appear;
    rimLight.intensity = 0.7 * light * appear;
    red.intensity = 0.9 * glow;
  }

  return { group, update };
}
