import * as THREE from 'three';
import type { TransitionKind } from './types';

const KIND_ID: Record<TransitionKind, number> = {
  cut: 0,
  fade: 1,
  filmburn: 2,
  redbeam: 3,
  powercut: 4,
  nitrogen: 5,
  velvet: 6,
};

const vertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const fragment = /* glsl */ `
uniform sampler2D tA;
uniform sampler2D tB;
uniform float uHasA;
uniform float uHasB;
uniform float uProgress;
uniform int uKind;
uniform float uTime;
uniform float uAspect;
uniform float uFade;   // global fade to black (pre-show)
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}
// cellular distance for the nitrogen bubbles
float cells(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float d = 1.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y);
    vec2 o = vec2(hash(i + g), hash(i + g + 17.0));
    d = min(d, length(g + o - f));
  }
  return d;
}

vec3 sampleA(vec2 uv) { return uHasA > 0.5 ? texture2D(tA, uv).rgb : vec3(0.0); }
vec3 sampleB(vec2 uv) { return uHasB > 0.5 ? texture2D(tB, uv).rgb : vec3(0.0); }

void main() {
  vec2 uv = vUv;
  float p = clamp(uProgress, 0.0, 1.0);
  vec3 col;

  if (uKind == 0) {                       // cut
    col = p < 0.5 ? sampleA(uv) : sampleB(uv);
  } else if (uKind == 1) {                // fade (crossfade)
    float e = p * p * (3.0 - 2.0 * p);
    col = mix(sampleA(uv), sampleB(uv), e);
  } else if (uKind == 2) {                // filmburn: holes burn through A with hot edges, then B
    vec2 q = vec2(uv.x * uAspect, uv.y);
    float n = fbm(q * 3.0 + vec2(0.0, uTime * 0.15)) * 0.75 + 0.25 * fbm(q * 14.0);
    float thr = p * 1.35 - 0.15;
    float edge = smoothstep(thr - 0.12, thr, n) - smoothstep(thr, thr + 0.02, n);
    float burnt = smoothstep(thr, thr + 0.02, n);  // 1 where A still stands
    vec3 a = sampleA(uv);
    // projector flicker on the outgoing frame
    a *= 0.9 + 0.2 * hash(vec2(floor(uTime * 24.0), 3.0));
    vec3 b = sampleB(uv);
    vec3 hot = mix(vec3(1.0, 0.45, 0.08), vec3(1.0, 0.95, 0.7), edge);
    col = mix(b, a, burnt);
    col += hot * edge * 3.0;
    col += vec3(1.0, 0.9, 0.7) * smoothstep(0.35, 0.5, p) * (1.0 - smoothstep(0.5, 0.75, p)) * 0.6;
  } else if (uKind == 3) {                // redbeam: a vertical light beam opens from the centre
    float d = abs(uv.x - 0.5) * uAspect;
    float w = pow(p, 1.6) * (uAspect * 0.5 + 0.2);
    float inside = 1.0 - smoothstep(w - 0.02, w + 0.02, d);
    float rim = exp(-abs(d - w) * 22.0) * (1.0 - p * 0.6);
    float core = exp(-d * 30.0) * smoothstep(0.0, 0.15, p) * (1.0 - smoothstep(0.4, 0.9, p));
    vec3 a = sampleA(uv) * (1.0 - 0.5 * smoothstep(0.0, 0.3, p));
    col = mix(a, sampleB(uv), inside);
    col += vec3(0.85, 0.12, 0.09) * rim * 2.5 + vec3(1.0, 0.75, 0.35) * core * 4.0;
  } else if (uKind == 4) {                // powercut: lights die, darkness, B buzzes on
    vec3 a = sampleA(uv);
    float off = step(0.18, p) + step(0.08, p) * step(p, 0.11);  // a stutter before going dark
    float dyingFlicker = 1.0 - off;
    vec3 outA = a * dyingFlicker * (1.0 - smoothstep(0.0, 0.18, p) * 0.4);
    float onT = clamp((p - 0.55) / 0.45, 0.0, 1.0);
    float buzz = step(0.5, hash(vec2(floor(uTime * 30.0), 7.0)));
    float bOn = onT < 0.35 ? buzz * onT * 2.0 : smoothstep(0.35, 1.0, onT);
    col = p < 0.55 ? outA : sampleB(uv) * bOn;
    col += vec3(0.6, 0.9, 1.0) * 0.04 * step(0.55, p) * (1.0 - onT) * buzz;
  } else if (uKind == 5) {                // nitrogen: bubbles dissolve A into B with cyan rims
    vec2 q = vec2(uv.x * uAspect, uv.y) * 9.0 + vec2(0.0, -uTime * 0.6);
    float c = cells(q) + 0.35 * fbm(q * 0.4);
    float thr = p * 1.5;
    float show = smoothstep(thr - 0.05, thr, c);
    float rim = smoothstep(thr - 0.12, thr - 0.04, c) - smoothstep(thr - 0.04, thr, c);
    col = mix(sampleB(uv), sampleA(uv), show);
    col += vec3(0.22, 0.74, 0.97) * max(rim, 0.0) * 2.2;
  } else {                                // velvet: slow fade to deep night, then B rises
    vec3 night = vec3(0.027, 0.043, 0.078) * 0.6;
    float down = smoothstep(0.0, 0.5, p);
    float up = smoothstep(0.5, 1.0, p);
    col = p < 0.5 ? mix(sampleA(uv), night, down) : mix(night, sampleB(uv), up);
  }

  col *= uFade;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

/**
 * Draws the final frame: one world's image, or two blended by a transition.
 * Worlds render linear, tone-mapped colour into their own target; this pass converts to the
 * output colour space.
 */
export class Compositor {
  readonly material: THREE.ShaderMaterial;
  private mesh: THREE.Mesh;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  /** Frozen copies of the screen (ping-pong), used to crossfade after an instant jump. */
  private snapshots = [0, 1].map(
    () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }),
  );
  private snapIndex = 0;

  constructor() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.material = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: {
        tA: { value: null },
        tB: { value: null },
        uHasA: { value: 0 },
        uHasB: { value: 0 },
        uProgress: { value: 0 },
        uKind: { value: 0 },
        uTime: { value: 0 },
        uAspect: { value: 16 / 9 },
        uFade: { value: 1 },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  setSize(w: number, h: number): void {
    this.snapshots.forEach((s) => s.setSize(w, h));
    this.material.uniforms.uAspect.value = w / h;
  }

  set(a: THREE.Texture | null, b: THREE.Texture | null, kind: TransitionKind, progress: number): void {
    const u = this.material.uniforms;
    u.tA.value = a;
    u.tB.value = b;
    u.uHasA.value = a ? 1 : 0;
    u.uHasB.value = b ? 1 : 0;
    u.uKind.value = KIND_ID[kind];
    u.uProgress.value = progress;
  }

  render(renderer: THREE.WebGLRenderer, time: number, to: THREE.WebGLRenderTarget | null = null): void {
    this.material.uniforms.uTime.value = time;
    renderer.setRenderTarget(to);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(null);
  }

  /** Freeze what is on screen now; returns the frozen image. */
  capture(renderer: THREE.WebGLRenderer, time: number): THREE.Texture {
    this.snapIndex = 1 - this.snapIndex;
    const rt = this.snapshots[this.snapIndex];
    this.render(renderer, time, rt);
    return rt.texture;
  }
}
