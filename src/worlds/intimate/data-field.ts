import * as THREE from 'three';
import { range } from './lighting';

const COUNT = 100;
const DIMMED = 30;

const motion = /* glsl */ `
  uniform float uTime, uReveal, uDim, uHeight;
  attribute vec3 aOrigin;
  attribute vec2 aSeed;
  varying float vLoss, vSeed, vArrival;

  vec3 prismCentre() {
    vSeed = aSeed.x;
    vLoss = 0.0;
    if (aSeed.y >= 0.0) {
      vLoss = smoothstep(aSeed.y * 0.58, aSeed.y * 0.58 + 0.32, uDim);
    }
    vArrival = smoothstep(vSeed * 0.45, vSeed * 0.45 + 0.52, uReveal);
    vec3 centre = aOrigin;
    centre.x += sin(aSeed.x * 21.9 + uTime * 0.79) * 0.025;
    centre.y += sin(aSeed.x * 15.4 + uTime * 0.71) * 0.031 - (1.0 - vArrival) * 0.16;
    centre.z += sin(aSeed.x * 18.7 + uTime * 0.47) * 0.074;
    return centre;
  }
`;

export class DataField {
  readonly root = new THREE.Group();
  readonly state = { reveal: 0, loss: 0 };
  private readonly uniforms = {
    uTime: { value: 0 },
    uReveal: { value: 0 },
    uDim: { value: 0 },
    uHeight: { value: 900 },
  };

  constructor() {
    const chosen = new Set([...Array(COUNT).keys()]
      .sort((a, b) => range(a + 110) - range(b + 110))
      .slice(0, DIMMED));
    const offsets = new Float32Array(COUNT * 3);
    const seeds = new Float32Array(COUNT * 2);
    for (let i = 0; i < COUNT; i++) {
      offsets[i * 3] = (i % 10 - 4.5) * 0.311 + (range(i + 307) - 0.5) * 0.019;
      offsets[i * 3 + 1] = (Math.floor(i / 10) - 4.5) * 0.301;
      offsets[i * 3 + 2] = (range(i + 511) - 0.5) * 0.31;
      seeds[i * 2] = range(i + 705);
      seeds[i * 2 + 1] = chosen.has(i) ? range(i + 902) : -1;
    }

    const gem = new THREE.OctahedronGeometry(1);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', gem.getAttribute('position'));
    geometry.setAttribute('normal', gem.getAttribute('normal'));
    geometry.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(offsets, 3));
    geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 2));
    geometry.instanceCount = COUNT;
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      vertexShader: /* glsl */ `
        ${motion}
        varying vec3 vFace;

        void main() {
          vec3 centre = prismCentre();
          float turn = 0.28 + vSeed * 2.8 + uTime * 0.21;
          mat2 rotate = mat2(cos(turn), -sin(turn), sin(turn), cos(turn));
          vec3 crystal = position * vec3(0.057, 0.090, 0.055);
          crystal.xz = rotate * crystal.xz;
          crystal *= mix(1.00, 0.60, vLoss) * mix(0.63, 1.0, vArrival);
          vFace = normal;
          vFace.xz = rotate * vFace.xz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(centre + crystal, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vLoss, vSeed, vArrival;
        varying vec3 vFace;

        void main() {
          float facet = max(0.0, dot(normalize(vFace), normalize(vec3(-0.55, 0.74, 0.38))));
          vec3 blue = mix(vec3(0.32, 0.92, 1.22), vec3(0.76, 1.10, 1.23), vSeed);
          vec3 ice = blue * mix(0.31, 2.06, facet);
          vec3 amber = vec3(0.95, 0.215, 0.094) * mix(0.24, 0.91, facet);
          gl_FragColor = vec4(mix(ice, amber, vLoss), vArrival);
        }
      `,
    });
    const prisms = new THREE.Mesh(geometry, material);
    prisms.frustumCulled = false;

    const pointGeometry = new THREE.BufferGeometry();
    pointGeometry.setAttribute('position', new THREE.BufferAttribute(offsets, 3));
    pointGeometry.setAttribute('aOrigin', new THREE.BufferAttribute(offsets, 3));
    pointGeometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 2));
    const halo = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        ${motion}
        void main() {
          vec4 eye = modelViewMatrix * vec4(prismCentre(), 1.0);
          gl_Position = projectionMatrix * eye;
          gl_PointSize = 0.29 * uHeight * projectionMatrix[1][1] / (-2.0 * eye.z);
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vLoss, vSeed, vArrival;
        void main() {
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float r = dot(p, p);
          float aura = exp(-r * 6.8) * (1.0 - smoothstep(0.55, 1.0, r));
          vec3 color = mix(vec3(0.18, 0.63, 0.92), vec3(0.52, 0.08, 0.02), vLoss);
          gl_FragColor = vec4(color, aura * vArrival * mix(0.26, 0.08, vLoss) * (0.72 + vSeed * 0.28));
        }
      `,
    });
    const glows = new THREE.Points(pointGeometry, halo);
    glows.frustumCulled = false;
    glows.renderOrder = 2;
    this.root.add(prisms, glows);
  }

  resize(height: number): void {
    this.uniforms.uHeight.value = height;
  }

  update(time: number): void {
    this.root.visible = this.state.reveal > 0.001;
    this.uniforms.uReveal.value = this.state.reveal;
    this.uniforms.uDim.value = this.state.loss;
    this.uniforms.uTime.value = time;
  }
}
