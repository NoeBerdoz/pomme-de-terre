import * as THREE from 'three';
import { BlendFunction, Effect, EffectAttribute } from 'postprocessing';

const noise = /* glsl */ `
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 uv) {
  vec2 i = floor(uv);
  vec2 f = fract(uv);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
    mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}`;

export function forestLight() {
  const uniforms = {
    forestTime: { value: 0 },
    aspect: { value: 16 / 9 },
    cut: { value: 0 },
    ember: { value: 0 },
    winter: { value: 0 },
    autumn: { value: 0 },
    night: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 frameUv;
      void main() {
        frameUv = position.xy * 0.5 + 0.5;
        gl_Position = vec4(position.xy, 0.999, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float forestTime, aspect, cut, ember, winter, autumn, night;
      varying vec2 frameUv;
      ${noise}

      float canopy(vec2 p, float size) {
        p *= size;
        vec2 cell = floor(p);
        vec2 offset = vec2(hash(cell + 12.0), hash(cell + 45.0));
        float r = length(fract(p) - 0.21 - offset * 0.58);
        return (1.0 - smoothstep(0.05, 0.44, r)) * pow(hash(cell - 18.0), 3.0);
      }
      void main() {
        vec2 p = vec2((frameUv.x - 0.5) * aspect, frameUv.y);
        vec2 sun = vec2(-0.46, 1.05);
        vec2 ray = p - sun;
        float halo = exp(-3.2 * dot(ray * vec2(0.64, 1.05), ray));
        float angle = atan(ray.x, -ray.y + 0.01);
        float breath = forestTime * 0.028;
        float ribbons = pow(0.5 + 0.5 * cos(angle * 26.0 + 0.95 + breath), 6.0);
        ribbons += pow(0.5 + 0.5 * cos(angle * 43.0 - breath), 10.0) * 0.45;
        ribbons *= smoothstep(-0.43, 0.12, angle) * (1.0 - smoothstep(0.8, 1.38, angle));
        float canopyLight = canopy(p + vec2(0.03, 0.00), 5.5) * 0.58
          + canopy(p + vec2(0.06, -0.09), 10.0) * 0.34
          + canopy(p - vec2(0.02, 0.08), 16.0) * 0.18;
        float leaves = noise(p * vec2(10.0, 13.0) + 4.0);
        float trunks = smoothstep(0.42, 0.9, noise(vec2(p.x * 16.0 + p.y * 0.32, p.y * 1.14)));
        vec3 green = mix(vec3(0.006, 0.013, 0.006), vec3(0.035, 0.062, 0.022), leaves);
        green *= 1.0 - trunks * 0.55;
        green += vec3(0.096, 0.078, 0.026) * canopyLight * (0.5 + halo);
        vec3 sunlight = vec3(0.30, 0.16, 0.048) * halo * (0.68 + (1.0 - leaves) * 0.38);
        sunlight += vec3(0.115, 0.060, 0.024) * ribbons * halo * (1.0 - cut * 0.46);
        vec3 woodland = (green + sunlight) * smoothstep(-0.15, 0.91, p.y);
        float earthHaze = mix(0.72, smoothstep(0.10, 0.94, p.y) * 0.66, cut);
        vec3 earth = vec3(0.040, 0.023, 0.010) * exp(-6.4 * dot(p - vec2(0.0, 0.29), p - vec2(0.0, 0.29)));
        vec3 light = woodland * (0.65 + earthHaze) + earth * cut;
        vec2 flare = p - vec2(-0.18 * aspect, 0.52);
        light += vec3(0.33, 0.027, 0.002) * ember * exp(-10.0 * dot(flare, flare));
        // Step 3's seasons: a cold, grey-blue winter wood; an amber autumn one.
        float grey = dot(light, vec3(0.3, 0.55, 0.15));
        light = mix(light, grey * vec3(0.82, 0.96, 1.32), winter * 0.85);
        light *= mix(vec3(1.0), vec3(1.32, 0.9, 0.52), autumn * 0.7);
        // The bridges: the wood sinks into a warm dark around the globe or the golden chip.
        vec2 centreGlow = p - vec2(0.2 * aspect, 0.48);
        light = mix(light, vec3(0.020, 0.012, 0.005) + vec3(0.05, 0.028, 0.009) * exp(-3.0 * dot(centreGlow, centreGlow)), night);
        gl_FragColor = vec4(light + vec3(0.0018, 0.0021, 0.0009), 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh, uniforms };
}

export function sunMotes(pixelRatio: number) {
  const positions: number[] = [];
  const seeds: number[] = [];
  let sequence = 623;
  const random = () => {
    sequence = (1664525 * sequence + 1013904223) >>> 0;
    return sequence / 4294967296;
  };
  for (let i = 0; i < 380; i++) {
    positions.push((random() - 0.5) * 3.5, random() * 2.3 - 0.3, random() * 2.0 - 1.15);
    seeds.push(random(), random());
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 2));
  const uniforms = {
    time: { value: 0 },
    density: { value: 1 },
    pixelRatio: { value: pixelRatio },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float time, density, pixelRatio;
      attribute vec2 seed;
      varying float opacity;
      void main() {
        float phase = time * 0.32 + seed.x * 6.28;
        vec3 p = position + vec3(sin(phase) * 0.083, cos(phase * 1.2) * 0.094, sin(phase * 0.74) * 0.1);
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp((1.9 + pow(seed.y, 3.0) * 4.7) / max(0.68, -view.z), 1.0, 7.0) * pixelRatio;
        float inSun = (1.0 - smoothstep(0.02, 0.73, abs(p.x + (p.y - 1.5) * 0.42)));
        opacity = inSun * (0.27 + 0.4 * sin(phase * 2.3) * sin(phase * 2.3)) * density;
        opacity *= smoothstep(0.2, 0.78, -view.z);
      }`,
    fragmentShader: /* glsl */ `
      varying float opacity;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float glow = exp(-dot(p, p) * 5.6);
        gl_FragColor = vec4(0.91, 0.49, 0.15, glow * opacity);
      }`,
  });
  const mesh = new THREE.Points(geometry, material);
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

const lensShader = /* glsl */ `
  uniform float focus, passingSoil, sepia, redRise;
  ${noise}
  void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
    vec3 color = inputColor.rgb;
    // One lightweight defocus ring for the plant behind the potato. Skip in all other shots.
    if (focus > 0.001 && depth > 0.9947) {
      vec2 radius = vec2(1.0 / aspect, 1.0) * 0.0052 * focus;
      vec3 dispersed = color * 2.0;
      float weight = 2.0;
      for (int i = 0; i < 6; i++) {
        float a = (float(i) + 0.25) * 1.0472;
        vec2 point = uv + vec2(cos(a), sin(a)) * radius;
        float w = smoothstep(0.9946, 0.9950, readDepth(point));
        dispersed += texture2D(inputBuffer, point).rgb * w;
        weight += w;
      }
      color = dispersed / weight;
    }
    // A near-lens earth horizon briefly occludes the cut as the camera drops beneath the turf.
    if (passingSoil > 0.001) {
      float edge = 1.3 * passingSoil - 0.15 + (noise(uv * 8.0) - 0.5) * 0.18;
      float curtain = smoothstep(1.0 - edge - 0.12, 1.0 - edge + 0.12, uv.y);
      float ground = noise(uv * vec2(60.0, 130.0)) * 0.55 + noise(uv * vec2(190.0, 430.0)) * 0.45;
      color = mix(color, vec3(0.027, 0.012, 0.004) * (0.1 + ground), curtain);
    }
    // Bridge 3 → 4: the warm light drifts to sepia, ready for the film-burn into the archive.
    if (sepia > 0.001) {
      float luma = dot(color, vec3(0.3, 0.59, 0.11));
      color = mix(color, luma * vec3(1.18, 0.95, 0.66), sepia);
    }
    // Bridge 5 → 6: a deep red rises from below, arming the red-beam transition.
    if (redRise > 0.001) {
      float from = smoothstep(1.05, -0.1, uv.y + (noise(uv * vec2(3.0, 2.0)) - 0.5) * 0.25);
      float shadowLuma = dot(color, vec3(0.3, 0.59, 0.11));
      color += vec3(0.42, 0.028, 0.012) * from * redRise * (1.0 - smoothstep(0.04, 0.35, shadowLuma));
    }
    vec2 p = uv - 0.5;
    color *= 1.0 - 0.62 * smoothstep(0.07, 0.54, dot(p, p * vec2(1.1, 0.89)));
    color *= 1.0 + (hash(uv * resolution) - 0.5) * 0.048;
    outputColor = vec4(color, inputColor.a);
  }`;

export class DioramaLens extends Effect {
  readonly focus: THREE.Uniform<number>;
  readonly passingSoil: THREE.Uniform<number>;
  readonly sepia: THREE.Uniform<number>;
  readonly redRise: THREE.Uniform<number>;

  constructor() {
    const focus = new THREE.Uniform(0);
    const passingSoil = new THREE.Uniform(0);
    const sepia = new THREE.Uniform(0);
    const redRise = new THREE.Uniform(0);
    super('DioramaLens', lensShader, {
      attributes: EffectAttribute.DEPTH,
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map([['focus', focus], ['passingSoil', passingSoil], ['sepia', sepia], ['redRise', redRise]]),
    });
    this.focus = focus;
    this.passingSoil = passingSoil;
    this.sepia = sepia;
    this.redRise = redRise;
  }
}
