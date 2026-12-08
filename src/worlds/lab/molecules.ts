import * as THREE from 'three';
import { specimenRandom } from '../forensic/specimen';

export interface MoleculePose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  roll: number;
  size: number;
}

const atomGeometry = new THREE.SphereGeometry(1, 12, 8);
const bondGeometry = new THREE.CylinderGeometry(1, 1, 1, 6).rotateZ(Math.PI / 2);

export class Molecules extends THREE.Group {
  private atoms: THREE.InstancedMesh;
  private bonds: THREE.InstancedMesh;
  private transform = new THREE.Object3D();
  private offset = new THREE.Vector3();
  private base = new THREE.Vector3();
  private uniform = { value: 1 };
  private active = 0;

  constructor(capacity: number, color: THREE.Color) {
    super();
    const material = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: color }, uGain: this.uniform },
      vertexShader: /* glsl */ `
        varying vec3 vNormal, vEye;
        void main() {
          vec4 view = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * mat3(instanceMatrix) * normal);
          vEye = -view.xyz;
          gl_Position = projectionMatrix * view;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uGain;
        varying vec3 vNormal, vEye;
        void main() {
          vec3 n = normalize(vNormal);
          vec3 eye = normalize(vEye);
          float rim = pow(1.0 - abs(dot(eye, n)), 2.3);
          float key = pow(max(0.0, dot(n, normalize(vec3(-0.42, 0.68, 0.72)))), 3.0);
          float spec = pow(max(0.0, dot(n, normalize(eye + vec3(-0.46, 0.65, 0.6)))), 23.0);
          vec3 col = uColor * (0.38 + rim * 1.50 + key * 0.96) + vec3(0.78, 0.91, 1.0) * spec * 0.42;
          gl_FragColor = vec4(col * uGain, 1.0);
        }
      `,
    });
    this.atoms = new THREE.InstancedMesh(atomGeometry, material, capacity * 2);
    this.bonds = new THREE.InstancedMesh(bondGeometry, material, capacity);
    for (const mesh of [this.atoms, this.bonds]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
    }
    this.add(this.atoms, this.bonds);
  }

  begin(gain = 1): void {
    this.active = 0;
    this.uniform.value = gain;
  }

  addMolecule(pose: MoleculePose): void {
    const { x, y, z, yaw, roll, size } = pose;
    if (size < 0.0001) return;
    const index = this.active++;
    const transform = this.transform;
    this.base.set(x, y, z);
    transform.rotation.set(0, yaw, roll, 'ZYX');
    transform.position.copy(this.base);
    transform.scale.set(size * 3.15, size * 0.33, size * 0.33);
    transform.updateMatrix();
    this.bonds.setMatrixAt(index, transform.matrix);
    transform.scale.setScalar(size);
    for (let side = 0; side < 2; side++) {
      this.offset.set((side ? 1 : -1) * size * 1.40, 0, 0).applyQuaternion(transform.quaternion);
      transform.position.copy(this.base).add(this.offset);
      transform.updateMatrix();
      this.atoms.setMatrixAt(index * 2 + side, transform.matrix);
    }
  }

  end(): void {
    this.atoms.count = this.active * 2;
    this.bonds.count = this.active;
    this.atoms.instanceMatrix.needsUpdate = true;
    this.bonds.instanceMatrix.needsUpdate = true;
  }
}

export function gasSeeds(count: number, seed: number) {
  const random = specimenRandom(seed);
  return Array.from({ length: count }, (_, i) => ({
    x: ((i % 5) - 2) * 0.031 + (random() - 0.5) * 0.019,
    y: Math.floor(i / 5) * 0.024 + (random() - 0.5) * 0.014,
    z: (random() - 0.35) * 0.052,
    phase: random() * Math.PI * 2,
    size: 0.0027 + random() * 0.0020,
    rate: 0.42 + random() * 0.50,
  }));
}
