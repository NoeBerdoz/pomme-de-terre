import * as THREE from 'three';

/*
 * The bridge from step 3 to step 4: a stylised globe in the diorama's amber / olive palette that
 * turns from the Andes to the Swiss Alps while a gold arc joins them.
 *
 * Land comes from public/textures/globe_land.png, baked from Natural Earth 1:50m land and lakes
 * (public domain, naturalearthdata.com): R = land, G = coastline, B = soft coastal glow,
 * equirectangular, longitude −180 at u = 0.
 */

export const ANDES = { lon: -72.5, lat: -13.5 };
export const ALPS = { lon: 8.2, lat: 46.6 };

/** Unit vector of a point on the globe, in the SphereGeometry's frame (matches its UVs). */
export function onGlobe(lon: number, lat: number, out = new THREE.Vector3()): THREE.Vector3 {
  const phi = (lon + 180) / 180 * Math.PI;
  const theta = THREE.MathUtils.degToRad(lat);
  return out.set(-Math.cos(phi) * Math.cos(theta), Math.sin(theta), Math.sin(phi) * Math.cos(theta));
}

/** Globe rotation (Euler XYZ) that brings (lon, lat) to face +Z, north up. */
export function facing(lon: number, lat: number): { x: number; y: number } {
  const phi = (lon + 180) / 180 * Math.PI;
  return { x: THREE.MathUtils.degToRad(lat), y: Math.PI / 2 - phi };
}

const noise = /* glsl */ `
  float gHash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float gNoise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(gHash(i), gHash(i + vec3(1, 0, 0)), f.x), mix(gHash(i + vec3(0, 1, 0)), gHash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(gHash(i + vec3(0, 0, 1)), gHash(i + vec3(1, 0, 1)), f.x), mix(gHash(i + vec3(0, 1, 1)), gHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }`;

function globeMaterial(land: THREE.Texture | null, uniforms: Record<string, THREE.IUniform>) {
  const andes = onGlobe(ANDES.lon, ANDES.lat);
  const alps = onGlobe(ALPS.lon, ALPS.lat);
  return new THREE.ShaderMaterial({
    uniforms: {
      ...uniforms,
      land: { value: land },
      hasLand: { value: land ? 1 : 0 },
      andes: { value: andes },
      alps: { value: alps },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vLocal;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vLocal = position;
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-view.xyz);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D land;
      uniform float hasLand, form, time, andesGlow, alpsGlow;
      uniform vec3 andes, alps;
      varying vec2 vUv;
      varying vec3 vLocal;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      ${noise}
      void main() {
        vec3 n = normalize(vLocal);
        // Forms out of sparks: a noisy threshold sweeps over the sphere, with a hot gold edge.
        float grain = gNoise(n * 7.0) * 0.65 + gNoise(n * 23.0) * 0.35;
        float edge = form * 1.25 - 0.12;
        if (grain > edge) discard;
        float rim = smoothstep(edge - 0.07, edge, grain) * step(form, 0.999);

        vec3 map = hasLand > 0.5 ? texture2D(land, vUv).rgb : vec3(step(0.55, gNoise(n * 3.0)), 0.0, 0.0);
        // Engraved look: fine hatching on the land, a faint graticule over the sea.
        float hatch = 0.5 + 0.5 * sin((vUv.x * 2.0 + vUv.y) * 1400.0);
        float lat = abs(fract(vUv.y * 12.0 + 0.5) - 0.5) / 12.0;
        float lon = abs(fract(vUv.x * 24.0 + 0.5) - 0.5) / 24.0 * cos((vUv.y - 0.5) * 3.14159);
        float grid = (1.0 - smoothstep(0.0, 0.0011, lat)) + (1.0 - smoothstep(0.0, 0.0009, lon));
        vec3 sea = mix(vec3(0.016, 0.017, 0.007), vec3(0.034, 0.032, 0.012), gNoise(n * 9.0));
        sea += vec3(0.10, 0.07, 0.025) * min(grid, 1.0) * 0.4;
        vec3 ground = mix(vec3(0.26, 0.14, 0.04), vec3(0.38, 0.23, 0.07), gNoise(n * 14.0));
        ground *= 0.86 + 0.14 * hatch;
        vec3 color = mix(sea, ground, map.r);
        color += vec3(0.85, 0.52, 0.16) * map.g * 0.7 + vec3(0.30, 0.17, 0.05) * map.b * 0.3;

        // Light from the upper left, as in the forest; a warm rim on the night side.
        vec3 light = normalize(vec3(-0.55, 0.62, 0.56));
        float diffuse = max(0.0, dot(vNormalView, light));
        float fresnel = pow(1.0 - max(0.0, dot(vNormalView, vViewDir)), 2.6);
        color *= 0.1 + 1.0 * diffuse;
        color += vec3(0.85, 0.50, 0.18) * fresnel * 0.45;

        // The two places: a pulsing gold glow (Andes first, the Alps once the arc arrives).
        float dA = acos(clamp(dot(n, andes), -1.0, 1.0));
        float dB = acos(clamp(dot(n, alps), -1.0, 1.0));
        float pulse = 0.82 + 0.18 * sin(time * 2.6);
        color += vec3(1.0, 0.68, 0.26) * (exp(-dA * dA * 900.0) * 3.2 + exp(-dA * dA * 90.0) * 0.5) * andesGlow * pulse;
        color += vec3(1.0, 0.72, 0.30) * (exp(-dB * dB * 1400.0) * 3.6 + exp(-dB * dB * 120.0) * 0.6) * alpsGlow * pulse;

        color += vec3(1.0, 0.62, 0.22) * rim * 3.0;
        gl_FragColor = vec4(color, 1.0);
      }`,
  });
}

function halo(uniforms: Record<string, THREE.IUniform>) {
  return new THREE.Mesh(
    new THREE.SphereGeometry(1.16, 64, 32),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vec4 view = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-view.xyz);
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: /* glsl */ `
        uniform float form;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          float facing = max(0.0, dot(-vNormalView, vViewDir));
          float glow = pow(facing, 5.0) * smoothstep(0.98, 0.55, facing);
          gl_FragColor = vec4(vec3(0.95, 0.58, 0.22) * glow * 0.9 * form, 1.0);
        }`,
    }),
  );
}

/** The gold arc from the Andes to the Alps, lifted above the surface; drawn up to `progress`. */
function arc(uniforms: Record<string, THREE.IUniform>) {
  const from = onGlobe(ANDES.lon, ANDES.lat);
  const to = onGlobe(ALPS.lon, ALPS.lat);
  const angle = from.angleTo(to);
  const axis = new THREE.Vector3().crossVectors(from, to).normalize();
  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= 96; i++) {
    const t = i / 96;
    // Bowed toward the north (off the great circle) so the arc reads as a curve from the front.
    const p = from.clone().applyAxisAngle(axis, angle * t).addScaledVector(axis, 0.3 * Math.sin(Math.PI * t)).normalize();
    points.push(p.multiplyScalar(1.004 + 0.13 * Math.sin(Math.PI * t)));
  }
  const curve = new THREE.CatmullRomCurve3(points);
  const geometry = new THREE.TubeGeometry(curve, 160, 0.0085, 8, false);
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying float along;
      void main() {
        along = uv.x;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float progress, time;
      varying float along;
      void main() {
        if (along > progress) discard;
        float head = exp(-(progress - along) * 40.0);
        float shimmer = 0.85 + 0.15 * sin(along * 60.0 - time * 5.0);
        vec3 gold = vec3(1.0, 0.70, 0.28) * (1.3 * shimmer + head * 4.5);
        gl_FragColor = vec4(gold, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  const spark = new THREE.Mesh(
    new THREE.SphereGeometry(0.022, 16, 12),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 3.0, 1.2), transparent: true, depthWrite: false }),
  );
  return { mesh, spark, curve };
}

export function swissGlobe(land: THREE.Texture | null) {
  const form = { value: 0 };
  const time = { value: 0 };
  const progress = { value: 0 };
  const andesGlow = { value: 0 };
  const alpsGlow = { value: 0 };
  const shared = { form, time, andesGlow, alpsGlow };
  if (land) {
    land.colorSpace = THREE.NoColorSpace;
    land.anisotropy = 4;
  }

  const group = new THREE.Group();
  const tilt = new THREE.Group();
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 64), globeMaterial(land, shared));
  const route = arc({ progress, time });
  tilt.add(sphere, route.mesh, route.spark);
  group.add(halo({ form }), tilt);

  /** turn: 0 = Andes in front, 1 = Alps in front. */
  const state = { turn: 0 };
  const start = facing(ANDES.lon - 22, ANDES.lat + 4);
  // The end keeps the Andes on the left limb, so the whole arc reads, with the Alps right of centre.
  const end = facing(ALPS.lon - 34, ALPS.lat - 14);

  function update(t: number): void {
    time.value = t;
    const k = state.turn;
    tilt.rotation.set(
      THREE.MathUtils.lerp(start.x, end.x, k),
      THREE.MathUtils.lerp(start.y, end.y, k) + 0.02 * Math.sin(t * 0.3),
      0,
    );
    route.mesh.visible = progress.value > 0.001;
    route.spark.visible = progress.value > 0.001 && progress.value < 0.995;
    route.curve.getPointAt(Math.min(1, progress.value), route.spark.position);
  }

  return { group, form, progress, andesGlow, alpsGlow, state, update };
}
