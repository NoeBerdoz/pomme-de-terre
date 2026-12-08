import * as THREE from 'three';
import { ALERT, NITROGEN, specimenRandom } from '../forensic/specimen';
import { Molecules } from './molecules';

const curvature = (y: number, z: number) => -0.022 * Math.sin(y * 11.0 + 0.29) + 0.022 * Math.cos(z * 17.0 + y * 3.0);

function ribbon(offset: number, color: string, metal: boolean, thickness: number) {
  const geo = new THREE.BoxGeometry(thickness, 0.297, 0.119, 1, 35, 20);
  const positions = geo.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    positions.setX(i, positions.getX(i) + curvature(positions.getY(i), positions.getZ(i)));
  }
  geo.computeVertexNormals();
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTint: { value: new THREE.Color(color) },
      uMetal: { value: metal ? 1 : 0 },
      uTime: { value: 0 },
    },
    transparent: !metal,
    depthWrite: metal,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    vertexShader: /* glsl */ `
      varying vec3 vNormal, vEye, vPart;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vPart = position;
        vNormal = normalize(normalMatrix * normal);
        vEye = -view.xyz;
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTint;
      uniform float uMetal, uTime;
      varying vec3 vNormal, vEye, vPart;
      void main() {
        vec3 n = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 eye = normalize(vEye);
        vec3 r = reflect(-eye, n);
        float rim = pow(1.0 - max(0.0, dot(n, eye)), 2.6);
        float sweep = sin(vPart.y * 49.0 + vPart.z * 25.0 - uTime * 0.81);
        float bright = exp(-abs(r.y + 0.29 + sweep * 0.17) * 6.6);
        float line = exp(-abs(vPart.z - 0.047 - 0.010 * sweep) * 88.0);
        float lip = smoothstep(0.056, 0.060, abs(vPart.z)) + smoothstep(0.143, 0.148, abs(vPart.y));
        float grain = sin(vPart.y * 635.0 + sin(vPart.z * 87.0) * 2.0) * 0.5 + 0.5;
        vec3 glass = uTint * (0.16 + bright * 0.99 + rim * 0.94 + lip * 0.80 + line * 0.69);
        vec3 foil = vec3(0.12, 0.18, 0.25)
          + vec3(0.68, 0.84, 1.0) * (0.11 * grain + bright * 1.13 + lip * 0.44 + line * 0.94);
        float alpha = clamp(0.087 + bright * 0.19 + rim * 0.22 + lip * 0.55 + line * 0.33, 0.0, 0.90);
        gl_FragColor = vec4(mix(glass, foil, uMetal), mix(alpha, 1.0, uMetal));
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.x = offset;
  return mesh;
}

function moisture(count: number): THREE.InstancedMesh {
  const droplet = new THREE.SphereGeometry(1, 10, 7);
  const positions = droplet.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const y = positions.getY(i);
    const taper = 0.84 - 0.43 * y;
    positions.setXYZ(i, positions.getX(i) * taper, y, positions.getZ(i) * taper);
  }
  droplet.computeVertexNormals();
  const drops = new THREE.InstancedMesh(droplet,
    new THREE.MeshPhysicalMaterial({
      color: '#c9edff', metalness: 0.43, roughness: 0.15, clearcoat: 1,
      emissive: '#58b9e8', emissiveIntensity: 0.28,
    }), count);
  drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  drops.frustumCulled = false;
  return drops;
}

export class FilmSection extends THREE.Group {
  private laminate = [
    ribbon(-0.041, '#55b8fb', false, 0.007),
    ribbon(-0.018, '#64d9ff', false, 0.006),
    ribbon(0.004, '#eff6ff', true, 0.0024),
    ribbon(0.026, '#b3e7ff', false, 0.007),
  ];
  private n2 = new Molecules(22, NITROGEN);
  private o2 = new Molecules(15, ALERT);
  private drops = moisture(14);
  private transform = new THREE.Object3D();
  private sample = new THREE.Group();
  private seeds = (() => {
    const random = specimenRandom(752);
    return Array.from({ length: 44 }, () => ({
      x: random(), y: random() * 0.242 - 0.121, z: random() * 0.151 - 0.075,
      phase: random(), rate: 0.60 + random() * 0.54,
      size: 0.003 + random() * 0.0029,
    }));
  })();

  constructor() {
    super();
    this.sample.add(...this.laminate, this.n2, this.o2, this.drops);
    this.add(this.sample);
  }

  update(entry: number, time: number, aspect: number): void {
    this.visible = entry > 0.001;
    if (!this.visible) return;
    const fit = Math.min(1, aspect / (16 / 9));
    this.position.set(-0.180 * fit, 0.015 - (1 - entry) * 0.046, (1 - entry) * -0.14);
    this.scale.setScalar((0.53 + entry * 0.52) * fit);
    this.sample.rotation.set(0.09, -0.71 - (1 - entry) * 0.43 + Math.sin(time * 0.36) * 0.032, -0.24);
    this.laminate.forEach((mesh, i) => {
      mesh.position.x = (i - 1.55) * (0.012 + entry * 0.025);
      mesh.material.uniforms.uTime.value = time;
    });
    this.n2.begin(0.85);
    this.o2.begin(0.73);
    let drop = 0;
    this.seeds.forEach((seed, i) => {
      const f = (time * seed.rate * 0.32 + seed.phase) % 1;
      const y = seed.y + Math.sin(time * 0.58 + seed.x * 11) * 0.012;
      const z = seed.z + Math.cos(time * 0.68 + seed.y * 24) * 0.013;
      const bend = curvature(y, z);
      const size = seed.size * THREE.MathUtils.smoothstep(entry, 0.27, 0.96);
      const spin = time * seed.rate + seed.phase * Math.PI * 2;
      if (i < 20) {
        const x = bend - 0.078 - seed.x * 0.13 + Math.sin(spin) * 0.018;
        this.n2.addMolecule({ x, y, z, size, yaw: spin * 0.67, roll: spin });
      } else {
        // A three-dimensional incoming path reflects at the outermost film surface.
        const edgeZ = -0.053 + z * 0.16;
        const rebound = y + Math.max(0, f - 0.5) * (0.09 * (seed.x - 0.5));
        const barrier = curvature(rebound, edgeZ) + 0.062;
        const x = barrier + Math.pow(Math.abs(2 * f - 1), 1.09) * (0.052 + seed.x * 0.106);
        const weight = THREE.MathUtils.smoothstep(f, 0, 0.16) * (1 - THREE.MathUtils.smoothstep(f, 0.83, 1));
        if (i % 2 === 0) {
          this.o2.addMolecule({ x, y: rebound, z: edgeZ, size: size * weight, yaw: spin, roll: spin * 0.73 });
        } else {
          this.transform.position.set(x, rebound, edgeZ);
          this.transform.scale.set(size * weight, size * weight * 1.5, size * weight);
          this.transform.rotation.z = 0.60;
          this.transform.updateMatrix();
          this.drops.setMatrixAt(drop++, this.transform.matrix);
        }
      }
    });
    this.n2.end();
    this.o2.end();
    this.drops.count = drop;
    this.drops.instanceMatrix.needsUpdate = true;
  }
}
