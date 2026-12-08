import * as THREE from 'three';
import { SimplifyModifier } from 'three/addons/modifiers/SimplifyModifier.js';
import type { AssetLibrary } from '../../core/assets';
import { bag, chip, type ChipKind } from '../../shared/props';

export const BAG_HEIGHT = 0.3224;
export const FILL_Y = -BAG_HEIGHT / 2 + BAG_HEIGHT * 0.57;
export const NITROGEN = new THREE.Color('#38bdf8');
export const ALERT = new THREE.Color('#ff2e2e');

export function specimenRandom(seed: number): () => number {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const white = new Uint8Array([255, 255, 255, 255]);
const fallbackMap = new THREE.DataTexture(white, 1, 1);
fallbackMap.needsUpdate = true;

export interface SpecimenLook {
  scan: { value: number };
  light: { value: number };
  alert: { value: number };
  scanLight: { value: number };
}

export function specimenLook(scan = 0.19): SpecimenLook {
  return { scan: { value: scan }, light: { value: 1 }, alert: { value: 0 }, scanLight: { value: 0 } };
}

/** Render the original print above the sweep and a translucent diagnostic surface behind it. */
export function scanBag(assets: AssetLibrary, look: SpecimenLook, color: THREE.Color, lab = false): THREE.Object3D {
  const shell = bag(assets);
  (shell.getObjectByName('bag_shell') ?? shell).traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const apply = (source: THREE.MeshStandardMaterial) => new THREE.ShaderMaterial({
      uniforms: {
        uScan: look.scan,
        uLight: look.light,
        uAlert: look.alert,
        uScanLight: look.scanLight,
        uColor: { value: color },
        uFill: { value: FILL_Y },
        uRed: { value: ALERT },
        uPrint: { value: source.map ?? fallbackMap },
        uLab: { value: lab ? 1 : 0 },
      },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vPart;
        varying vec3 vNormal;
        varying vec3 vEye;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vPart = position;
          vec4 view = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vEye = -view.xyz;
          gl_Position = projectionMatrix * view;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uPrint;
        uniform float uScan, uLight, uAlert, uScanLight, uLab, uFill;
        uniform vec3 uColor, uRed;
        varying vec3 vPart, vNormal, vEye;
        varying vec2 vUv;
        void main() {
          vec3 n = normalize(vNormal);
          vec3 eye = normalize(vEye);
          float seen = smoothstep(-0.004, 0.004, uScan - vPart.y);
          float rim = pow(1.0 - max(0.0, dot(n, eye)), 2.7);
          float light = max(0.0, dot(n, normalize(vec3(-0.55, 0.65, 1.0))));
          float strip = pow(max(0.0, dot(n, normalize(vec3(-0.6, 0.25, 0.75)))), 23.0);
          vec3 print = texture2D(uPrint, vUv).rgb;
          vec3 foil = print * (0.16 + 0.39 * light) + vec3(0.28, 0.53, 0.72) * (0.22 * strip + 0.1 * rim);
          float crest = cos((vPart.y + vPart.z * 0.20) * 970.0);
          float trace = smoothstep(0.58, 1.0, crest) * (1.0 - smoothstep(1.5, 5.0, fwidth(vPart.y * 970.0)));
          float meridian = smoothstep(0.94, 1.0, cos((vPart.x + vPart.z * 0.38) * 226.0));
          float seam = smoothstep(0.133, 0.154, abs(vPart.y)) * 0.18;
          vec3 xray = uColor * (0.31 + 1.38 * rim + 0.21 * strip + mix(0.24, 0.09, uLab) * trace + 0.09 * meridian);
          xray += print * mix(0.034, 0.18, uLab) + 0.08 * strip;
          float opacity = 0.08 + rim * 0.68 + 0.14 * strip + 0.05 * trace + seam + 0.095 * uLab;
          float empty = smoothstep(uFill - 0.002, uFill + 0.002, vPart.y);
          float reveal = 1.0 - smoothstep(0.0, 0.021, vPart.y - mix(uFill, 0.166, uAlert));
          float alert = empty * reveal * uAlert;
          float hatch = smoothstep(0.46, 0.80, fract((vPart.x + vPart.y * 0.85 + vPart.z * 0.34) * 127.0));
          xray = mix(xray, uRed * (0.56 + rim * 1.65 + hatch * 0.65 + trace * 0.13), alert * 0.97);
          opacity = mix(opacity, 0.24 + rim * 0.45 + hatch * 0.17, alert);
          float band = exp(-abs(vPart.y - uScan) * 300.0) * uScanLight;
          vec3 col = mix(foil, xray, seen) + uColor * band * 2.8;
          gl_FragColor = vec4(col * uLight, clamp(mix(1.0, opacity, seen) + band * 0.34, 0.0, 1.0));
        }
      `,
    });
    object.material = Array.isArray(object.material) ? object.material.map(apply) : apply(object.material);
    object.renderOrder = 3;
  });
  return shell;
}

type PackedVariant = { geometry: THREE.BufferGeometry; map: THREE.Texture };
const packedVariants = new WeakMap<AssetLibrary, Promise<PackedVariant[]>>();

export function preparePackedChips(assets: AssetLibrary): Promise<PackedVariant[]> {
  const cached = packedVariants.get(assets);
  if (cached) return cached;
  const modifier = new SimplifyModifier();
  const response = Promise.all(Array.from({ length: 5 }, async (_, i) => {
    const kind = `chip_var_0${i + 1}` as ChipKind;
    const source = chip(assets, kind);
    let mesh: THREE.Mesh | undefined;
    source.traverse((object) => {
      if (object instanceof THREE.Mesh && !mesh) mesh = object;
    });
    const geometry = mesh!.geometry as THREE.BufferGeometry;
    const material = mesh!.material as THREE.MeshStandardMaterial;
    const count = geometry.getAttribute('position').count;
    const packed = count > 1000 ? await modifier.modify(geometry, Math.floor(count * 0.76)) : geometry;
    packed.computeBoundingBox();
    return { geometry: packed, map: material.map ?? fallbackMap };
  }));
  packedVariants.set(assets, response);
  return response;
}

/** The lower 57% is a repeatable packing arrangement shared by the scan and the protected bag. */
export function chipPile(variants: PackedVariant[], look: SpecimenLook, full: boolean, xray: boolean): THREE.Group {
  const random = specimenRandom(184);
  const pile = new THREE.Group();
  const instances = variants.map(({ geometry, map }) => {
    const material = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        uScan: look.scan,
        uLight: look.light,
        uColor: { value: new THREE.Color(xray ? '#49d9dd' : '#ef9b3c') },
        uChipMap: { value: map },
        uXray: { value: xray ? 1 : 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormal;
        varying float vY;
        varying vec2 vUv;
        void main() {
          vec4 p = instanceMatrix * vec4(position, 1.0);
          vNormal = normalize(mat3(instanceMatrix) * normal);
          vY = p.y;
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * p;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uScan, uLight, uXray;
        uniform vec3 uColor;
        uniform sampler2D uChipMap;
        varying vec3 vNormal;
        varying float vY;
        varying vec2 vUv;
        void main() {
          if (vY > uScan + 0.001) discard;
          vec3 n = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
          float lit = 0.18 + 0.82 * max(0.0, dot(n, normalize(vec3(-0.45, 0.75, 0.55))));
          float curl = pow(1.0 - abs(n.z), 4.0);
          vec3 tex = texture2D(uChipMap, vUv).rgb;
          float grain = 0.52 + 0.48 * tex.r;
          vec3 gold = mix(uColor, tex, 0.63) * (0.34 + lit * 0.98);
          vec3 scan = uColor * (lit * 0.45 + 0.32 * curl) * grain;
          gl_FragColor = vec4(mix(gold, scan, uXray) * uLight, 1.0);
        }
      `,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, 32);
    mesh.count = 0;
    pile.add(mesh);
    return mesh;
  });

  const transform = new THREE.Object3D();
  const extents = new THREE.Box3();
  const rowCount = full ? 10 : 6;
  for (let row = 0; row < rowCount; row++) {
    const y = -0.123 + row * 0.027;
    const width = Math.abs(y) > 0.10 ? 0.124 : 0.143;
    for (let depth = 0; depth < 2; depth++) {
      for (let col = 0; col < 4; col++) {
        const jitter = (random() - 0.5) * 0.032;
        const stagger = (row % 2 === 0 ? -1 : 1) * (depth === 0 ? 0.008 : -0.008);
        transform.position.set((col / 3 - 0.5) * width + jitter + stagger,
          y + (random() - 0.5) * 0.022, (depth - 0.5) * 0.026 + (random() - 0.5) * 0.021);
        transform.rotation.set(0.40 + random() * 1.80, (random() - 0.5) * 2.0, random() * Math.PI * 2);
        transform.scale.setScalar(0.64 + random() * 0.36);
        transform.updateMatrix();
        const mesh = instances[(row * 3 + depth + col) % instances.length];
        extents.copy(mesh.geometry.boundingBox!).applyMatrix4(transform.matrix);
        const top = full ? BAG_HEIGHT / 2 - 0.012 : FILL_Y - 0.002;
        transform.position.y -= Math.max(0, extents.max.y - top);
        transform.position.y += Math.max(0, -BAG_HEIGHT / 2 + 0.009 - extents.min.y);
        const side = Math.max(0, extents.max.x - 0.086) - Math.max(0, -extents.min.x - 0.086);
        transform.position.x -= side;
        transform.updateMatrix();
        mesh.setMatrixAt(mesh.count++, transform.matrix);
      }
    }
  }
  for (const mesh of instances) mesh.computeBoundingSphere();
  return pile;
}
