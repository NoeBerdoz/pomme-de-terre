import * as THREE from 'three';
import { BlendFunction, Effect } from 'postprocessing';

const filmShader = /* glsl */ `
  uniform float clock, specimen, splice, veil;
  float filmHash(vec2 p) {
    vec3 v = fract(vec3(p.xyx) * 0.1031);
    v += dot(v, v.yzx + 33.33);
    return fract((v.x + v.y) * v.z);
  }

  void mainUv(inout vec2 uv) {
    // Gate weave: a calm, eased drift between random offsets (6 per second), not a per-frame jump.
    float t = clock * 6.0;
    float frame = floor(t);
    float k = smoothstep(0.0, 1.0, fract(t));
    vec2 from = vec2(filmHash(vec2(frame, 81.0)), filmHash(vec2(frame, 27.0)));
    vec2 to = vec2(filmHash(vec2(frame + 1.0, 81.0)), filmHash(vec2(frame + 1.0, 27.0)));
    uv += (mix(from, to, k) - 0.5) * vec2(0.0007, 0.0012) * (1.0 - specimen * 0.5);
    uv += vec2(sin(clock * 1.3), cos(clock * 0.9)) * 0.0003;
  }

  void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    float frame = floor(clock * 18.0);
    float luma = dot(max(inputColor.rgb, 0.0), vec3(0.25, 0.61, 0.14));
    float exposure = 0.97 + filmHash(vec2(frame, 3.0)) * 0.045 + sin(clock * 21.0) * 0.01;
    float density = pow(max(0.0, (luma - 0.023) * exposure), mix(1.03, 1.17, specimen));
    float olive = clamp((inputColor.g - inputColor.r) * 4.2 + 0.04, 0.0, 0.59) * (1.0 - specimen);
    vec3 tint = mix(vec3(1.36, 1.04, 0.67), vec3(0.83, 1.09, 0.55), olive);

    // The grain size is tied to the projected gate, independent of display DPR.
    vec2 pixel = floor(uv * vec2(1040.0 * aspect, 1040.0) * 0.82);
    float grit = filmHash(pixel + vec2(frame * 5.0, -frame * 19.0)) - 0.5;
    float clusters = filmHash(floor(pixel * 0.43) + frame) - 0.5;
    density *= 1.0 + 0.27 * grit + 0.13 * clusters;
    density += grit * (0.021 + 0.011 * (1.0 - specimen));

    float damageFrame = floor(clock * 4.2);
    float scratchX = 0.07 + filmHash(vec2(damageFrame, 15.0)) * 0.86;
    float scratchWidth = 0.0006 + filmHash(vec2(damageFrame, 31.0)) * 0.0009;
    float scratch = 1.0 - smoothstep(0.0, scratchWidth, abs(uv.x - scratchX - uv.y * 0.006));
    scratch *= smoothstep(0.16, 0.32, uv.y + filmHash(vec2(damageFrame, 45.0)) * 0.28);
    scratch *= step(0.27, filmHash(vec2(damageFrame, 71.0))) * (0.055 + 0.021 * grit);

    vec2 dustFrame = uv * vec2(72.0 * aspect, 72.0);
    vec2 dustCell = floor(dustFrame + 0.19);
    float dustPick = filmHash(dustCell + floor(clock * 12.0) * 3.0);
    vec2 dustCenter = vec2(filmHash(dustCell + 1.0), filmHash(dustCell - 9.0)) - 0.5;
    vec2 dustP = fract(dustFrame + 0.19) - 0.5 - dustCenter * 0.6;
    float dust = (1.0 - smoothstep(0.03, 0.16, length(dustP * vec2(0.75, 1.0)))) * step(0.997, dustPick);
    density = max(0.0, density * (1.0 - dust * 0.8) + scratch);
    // Between two shots the picture dissolves into bare, flickering sepia grain.
    density = mix(density, 0.17 + grit * 0.09 + clusters * 0.05, veil);

    vec2 frameCenter = (uv - 0.5) * vec2(1.08, 1.0);
    float falloff = 1.0 - 0.75 * smoothstep(0.08, 0.52, dot(frameCenter, frameCenter));
    vec2 gate = max(abs(uv - 0.5) - vec2(0.459, 0.455), 0.0);
    float frameMask = 1.0 - smoothstep(0.024, 0.030, length(gate));
    vec3 result = (density * tint * falloff + vec3(0.009, 0.005, 0.002)) * frameMask;
    result += vec3(1.13, 0.72, 0.4) * splice * max(0.0, 0.48 - uv.y * 0.22) * (1.0 + grit * 0.6);
    outputColor = vec4(result, inputColor.a);
  }`;

export class NewsreelFilm extends Effect {
  readonly clock: THREE.Uniform<number>;
  readonly specimen: THREE.Uniform<number>;
  readonly splice: THREE.Uniform<number>;
  readonly veil: THREE.Uniform<number>;

  constructor() {
    const clock = new THREE.Uniform(0);
    const specimen = new THREE.Uniform(1);
    const splice = new THREE.Uniform(0);
    const veil = new THREE.Uniform(0);
    super('NewsreelFilm', filmShader, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map([['clock', clock], ['specimen', specimen], ['splice', splice], ['veil', veil]]),
    });
    this.clock = clock;
    this.specimen = specimen;
    this.splice = splice;
    this.veil = veil;
  }
}
