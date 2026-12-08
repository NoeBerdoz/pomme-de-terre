import * as THREE from 'three';
import { HASH } from '../../shared/glsl';

export const range = (seed: number): number => THREE.MathUtils.euclideanModulo(
  Math.sin(seed * 127.1 + 23.7) * 43758.5453, 1,
);

export function nightBackdrop() {
  const night = new THREE.Color('#070b14');
  const material = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uNight: { value: night },
      uAspect: { value: 16 / 9 },
      uTime: { value: 0 },
      uBeams: { value: 1 },
      uPressure: { value: 0 },
      uData: { value: 0 },
      uAir: { value: 0 },
      uFinale: { value: 0 },
      uLab: { value: 0 },
      uBag: { value: new THREE.Vector2(-0.45, 0) },
      uHalo: { value: 0 },
      uHaze: { value: 0 },
      uFlash: { value: 0 },
      uLeft: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vFrame;
      void main() {
        vFrame = position.xy;
        gl_Position = vec4(position.xy, 0.999, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vFrame;
      uniform vec3 uNight;
      uniform float uAspect, uTime, uBeams, uPressure, uData, uAir, uFinale, uLab, uHalo, uHaze, uFlash, uLeft;
      uniform vec2 uBag;
      ${HASH}

      float halo(vec2 p, vec2 centre, vec2 spread) {
        vec2 d = (p - centre) / spread;
        return exp(-dot(d, d));
      }

      float shaft(vec2 p, float centre, float width) {
        float base = smoothstep(-0.62, -0.38, p.y);
        float spread = width + (1.0 - p.y) * 0.075;
        float d = (p.x - centre) / spread;
        return exp(-d * d) * base * (0.38 + 0.52 * smoothstep(-0.50, 1.0, p.y));
      }

      void main() {
        vec2 p = vFrame;
        p.x *= uAspect / 1.77778;
        vec3 gold = vec3(0.32, 0.17, 0.067);
        vec3 blue = vec3(0.065, 0.15, 0.20);
        vec3 col = uNight * (1.12 - 0.38 * smoothstep(0.3, 1.35, length(p)));
        float breath = 0.96 + sin(uTime * 0.57) * 0.04;

        if (uBeams > 0.001) {
          float left = shaft(p, -0.50, 0.105) + 0.55 * halo(p, vec2(-0.50, -0.45), vec2(0.24, 0.20));
          float right = shaft(p, 0.50, 0.10) + 0.48 * halo(p, vec2(0.50, -0.45), vec2(0.24, 0.20));
          col += uBeams * breath * (left * gold * 0.14 * uLeft + right * mix(blue, gold, 0.34) * 0.23);
        }
        if (uLab > 0.001) {
          // Step 13's microscopy: navy, a clinical blue bulb behind the bag, a faint lens ring.
          vec2 b = (p - uBag) * vec2(1.0, 1.15);
          float bulb = exp(-dot(b, b) * 3.1);
          float ring = sin(length(b) * 23.0 - uTime * 0.22) * 0.06 + 0.94;
          vec3 lab = vec3(0.002, 0.005, 0.011) + vec3(0.009, 0.061, 0.109) * bulb * 1.15 * ring;
          col = mix(col, lab, uLab);
        }
        if (uHalo > 0.001) {
          vec2 b = (p - uBag) * vec2(1.25, 0.95);
          col += uHalo * exp(-dot(b, b) * 3.4) * vec3(0.42, 0.17, 0.05) * 0.55;
        }
        if (uHaze > 0.001) {
          col += uHaze * halo(p, uBag + vec2(0.05, -0.32), vec2(0.75, 0.42)) * gold * 0.22;
          col += uHaze * halo(p, uBag + vec2(0.0, 0.05), vec2(0.45, 0.55)) * gold * 0.08;
        }
        if (uPressure > 0.001) {
          col += uPressure * halo(p, vec2(0.03, 0.15), vec2(0.61, 0.52)) * gold * 0.13;
        }
        if (uData > 0.001) {
          col += uData * halo(p, vec2(0.49, 0.04), vec2(0.42, 0.69)) * blue * 0.18;
        }
        if (uAir > 0.001) {
          col += uAir * halo(p, vec2(-0.41, 0.06), vec2(0.46, 0.58)) * blue * 0.23;
          col += uAir * halo(p, vec2(-0.62, 0.28), vec2(0.44, 0.39)) * gold * 0.11;
        }
        if (uFinale > 0.001) {
          col += uFinale * halo(p, vec2(-0.12, -0.56), vec2(0.66, 0.42)) * gold * 0.30;
          col += uFinale * halo(p, vec2(0.02, -0.16), vec2(0.28, 0.33)) * gold * 0.11;
          col += uFinale * halo(p, vec2(0.31, -0.26), vec2(0.57, 0.42)) * blue * 0.17;
        }
        col += vec3(0.20, 0.10, 0.04) * uFlash * exp(-dot(p - uBag, p - uBag) * 1.5);
        col *= 0.98 + 0.06 * hash12(gl_FragCoord.xy + mod(floor(uTime * 12.0), 79.0));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -100;
  return mesh;
}

/** Feathered footprint and a brief impact wave on the otherwise invisible floor. */
export function contactPool(x: number, y: number, width: number, color: string) {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uAmount: { value: 0 },
      uRipple: { value: 1 },
      uShadow: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vFloor;
      void main() {
        vFloor = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vFloor;
      uniform vec3 uColor;
      uniform float uAmount, uRipple, uShadow;

      void main() {
        float r = length(vFloor);
        float falloff = exp(-r * r * 2.2) * (1.0 - smoothstep(0.70, 1.0, r));
        float contact = exp(-dot(vFloor * vec2(3.2, 5.1), vFloor * vec2(3.2, 5.1))) * uShadow;
        float waveDistance = (r - mix(0.07, 0.95, uRipple)) * 26.0;
        float wave = exp(-waveDistance * waveDistance) * pow(1.0 - uRipple, 2.0);
        gl_FragColor = vec4(uColor * (1.0 - contact * 0.88) + uColor * wave * 4.5,
                            (falloff * 0.55 + wave * 0.45) * uAmount);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.scale.set(width, width * 0.83, 1);
  mesh.position.set(x, y, 0);
  return mesh;
}

type Drift = 'dust' | 'air' | 'plume' | 'motes';

/** One draw call per stream. Depth-dependent bokeh is evaluated only over each sprite. */
export function floatingPoints(kind: Drift, count: number) {
  const seeds = new Float32Array(count * 3);
  for (let i = 0; i < seeds.length; i++) seeds[i] = range(i + 31);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
  const material = new THREE.ShaderMaterial({
    depthWrite: false,
    transparent: true,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uHeight: { value: 900 },
      uAmount: { value: 0 },
      uOpen: { value: 0 },
      uMode: { value: kind === 'dust' ? 0 : kind === 'air' ? 1 : kind === 'plume' ? 2 : 3 },
      uWarm: { value: 0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime, uHeight, uAmount, uOpen, uWarm;
      uniform int uMode;
      varying float vAlpha, vSoft, vHue;

      void main() {
        vec3 seed = position;
        float angle = seed.y * 6.283185;
        float phase = seed.z * 6.283185;
        float pulse = 0.76 + 0.24 * sin(phase + uTime * 0.67);
        vec3 p;
        float size;
        float strength;

        if (uMode == 0) {
          float side = seed.x < 0.5 ? -1.0 : 1.0;
          p = vec3(side * 2.04 + (fract(seed.x * 2.0) - 0.5) * 1.9,
                   0.02 + seed.y * 3.6, (seed.z - 0.5) * 4.0);
          p.x += sin(uTime * 0.32 + phase) * 0.19;
          p.y += sin(uTime * 0.23 + angle) * 0.28;
          vSoft = clamp(abs(p.z) * 0.42, 0.05, 0.92);
          vHue = step(0.0, side) * 0.57;
          strength = 0.14;
          size = mix(0.011, 0.061, seed.z) + vSoft * 0.069;
        } else if (uMode == 1) {
          // Six corridors between the seven blocks, expanding symmetrically.
          float lane = min(floor(seed.x * 6.0), 5.0) - 2.5;
          float orbit = sin(uTime * 0.62 + phase);
          p = vec3(lane * (0.58 + 0.43 * uOpen) + orbit * 0.15 * uOpen,
                   (seed.y - 0.5) * 1.57 + sin(uTime * 0.43 + phase) * 0.22,
                   (seed.z - 0.46) * 0.97 + cos(uTime * 0.52 + angle) * 0.16);
          vSoft = 0.16 + seed.z * 0.43;
          vHue = 0.67 + 0.30 * seed.z;
          strength = 0.70 * smoothstep(0.08, 0.64, uOpen);
          size = mix(0.039, 0.118, seed.y);
        } else if (uMode == 3) {
          // Laboratory flecks around the bag, cooling to cyan or warming to gold.
          p = vec3((seed.x - 0.5) * 7.4, (seed.y - 0.5) * 4.6, (seed.z - 0.5) * 3.2);
          p.x += sin(uTime * 0.21 + phase) * 0.16;
          p.y += sin(uTime * 0.17 + angle) * 0.14 + cos(uTime * 0.11 + phase) * 0.07;
          vSoft = clamp(abs(p.z) * 0.35, 0.05, 0.9);
          vHue = (1.0 - uWarm) * step(0.18, seed.x * 0.7 + seed.z * 0.3);
          strength = 0.42 * (0.4 + 0.6 * seed.y);
          size = mix(0.008, 0.042, seed.z * seed.z) + vSoft * 0.03;
        } else {
          float age = fract(seed.x + uTime * (0.087 + seed.y * 0.032));
          float spread = mix(0.076, 1.11, pow(age, 1.42));
          float curl = angle + age * 1.1;
          p = vec3(cos(curl) * spread + age * 0.49 + sin(phase + age * 5.0) * age * 0.24,
                   // Kept low: the plume must fade out below the thanks line on s18.
                   age * (0.27 + seed.z * 0.25),
                   sin(curl) * spread * 0.68);
          vSoft = 0.11 + seed.z * 0.67;
          vHue = step(0.58, seed.y);
          strength = 0.62 * smoothstep(0.04, 0.19, age) * (1.0 - smoothstep(0.42, 0.86, age));
          size = mix(0.036, 0.125, seed.z);
        }

        vec4 eye = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * eye;
        gl_PointSize = clamp(size * uHeight * projectionMatrix[1][1] / (-2.0 * eye.z), 1.25, 34.0);
        vAlpha = uAmount * strength * pulse;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha, vSoft, vHue;
      void main() {
        vec2 p = 2.0 * gl_PointCoord - 1.0;
        float r2 = dot(p, p);
        float luminance = exp(-r2 * mix(17.0, 4.8, vSoft)) * (1.0 - smoothstep(0.55, 1.0, r2));
        vec3 color = mix(vec3(2.4, 1.04, 0.28), vec3(0.39, 1.37, 1.91), vHue);
        gl_FragColor = vec4(color, vAlpha * luminance);
      }
    `,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return points;
}
