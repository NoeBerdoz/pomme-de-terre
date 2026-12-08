import * as THREE from 'three';
import type { AssetLibrary, ModelName } from '../../core/assets';
import { deepClone } from '../../shared/props';

export function model(assets: AssetLibrary, name: ModelName, part?: string): THREE.Object3D {
  const scene = assets.get(name)?.scene;
  const source = part ? scene?.getObjectByName(part) : scene;
  return source ? deepClone(source) : new THREE.Group();
}

export function standardMaterials(root: THREE.Object3D): THREE.MeshStandardMaterial[] {
  const materials = new Set<THREE.MeshStandardMaterial>();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.castShadow = false;
    object.receiveShadow = false;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (material instanceof THREE.MeshStandardMaterial) materials.add(material);
    }
  });
  return [...materials];
}

export function noTransmission(root: THREE.Object3D): void {
  for (const material of standardMaterials(root)) {
    if (material instanceof THREE.MeshPhysicalMaterial) material.transmission = 0;
  }
}

export function placeOn(object: THREE.Object3D, x: number, y: number, z: number): void {
  object.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) return;
  const centre = box.getCenter(new THREE.Vector3());
  object.position.add(new THREE.Vector3(x - centre.x, y - box.min.y, z - centre.z));
}

export function light(
  parent: THREE.Group,
  color: string,
  intensity: number,
  position: [number, number, number],
): THREE.DirectionalLight {
  const source = new THREE.DirectionalLight(color, intensity);
  source.position.set(...position);
  parent.add(source);
  return source;
}

const clipVertex = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = position.xy * .5 + .5;
  gl_Position = vec4(position.xy, .9999, 1.);
}
`;

function screenMesh(material: THREE.ShaderMaterial, order: number): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  return mesh;
}

/** The cyclorama light pools sit in screen space so the overlay keeps its contrast on every shot. */
export function backdrop() {
  const uniforms = { uLook: { value: 0 }, uTime: { value: 0 }, uWake: { value: 1 }, uOil: { value: 0 }, uCool: { value: 0 }, uTrouble: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: clipVertex,
    fragmentShader: /* glsl */ `
      uniform int uLook;
      uniform float uTime;
      uniform float uWake;
      uniform float uOil;
      uniform float uCool;
      uniform float uTrouble;
      varying vec2 vUv;

      float pool(vec2 uv, vec2 center, vec2 spread) {
        vec2 offset = (uv - center) / spread;
        return exp2(-dot(offset, offset) * 2.4);
      }

      float grain(vec2 pixel) {
        return fract(52.9829189 * fract(dot(pixel, vec2(.06711056, .00583715))));
      }

      void main() {
        vec2 uv = vUv;
        vec3 color;
        if (uLook == 0) {
          float wall = pool(uv, vec2(.73, .48), vec2(.55, .67));
          float softbox = pool(uv, vec2(.78, .64), vec2(.23, .53));
          color = vec3(.013, .0016, .0011) + vec3(.146, .010, .0042) * wall;
          color += vec3(.151, .050, .017) * softbox;
          color *= .45 + .55 * smoothstep(.22, .61, uv.x);
        } else if (uLook == 1) {
          float stage = smoothstep(.38, .65, uv.y) * smoothstep(.24, .46, uv.x);
          float engraved = pool(uv, vec2(.66, .67), vec2(.61, .54)) * stage;
          vec2 grid = abs(fract((uv - .5) * vec2(40., 22.5) + .5) - .5);
          float lines = 1. - smoothstep(.012, .043, min(grid.x, grid.y));
          color = vec3(.006, .004, .005) + vec3(.039, .026, .026) * engraved;
          color += engraved * lines * vec3(.028, .018, .015);
        } else if (uLook == 2) {
          float water = pool(uv, vec2(.48, .44), vec2(.68, .47));
          float light = pool(uv, vec2(.20, .58), vec2(.42, .45));
          color = vec3(.004, .011, .019) + vec3(.009, .058, .088) * water;
          color += vec3(.015, .04, .051) * light;
        } else if (uLook == 3) {
          float steel = pool(uv, vec2(.52, .50), vec2(.67, .40));
          color = vec3(.008, .008, .010) + vec3(.038, .046, .062) * steel;
          float gleam = exp2(-32. * abs(uv.y - .42 + .044 * uv.x));
          color += gleam * steel * vec3(.025, .033, .048);
        } else if (uLook == 4) {
          float oven = pool(uv, vec2(.49, .42), vec2(.61, .49));
          float core = pool(uv, vec2(.56, .33), vec2(.30, .31));
          color = vec3(.017, .004, .0015) + mix(vec3(.205, .042, .007), vec3(.28, .082, .012), uOil) * oven;
          color += vec3(.16, .068, .015) * core * uOil;
          // Ensachage: the oven glow gives way to a cold nitrogen blue (« on y revient »).
          color = mix(color, vec3(.004, .010, .018) + vec3(.020, .070, .110) * oven + vec3(.01, .04, .06) * core, uCool);
        } else {
          float halo = pool(uv, vec2(.5, .62), vec2(.46, .53));
          float flare = pool(uv, vec2(.5, .50), vec2(.29, .44));
          float leftLight = exp2(-65. * pow(uv.x - .79 + uv.y * .85, 2.));
          float rightLight = exp2(-70. * pow(uv.x - .18 - uv.y * .91, 2.));
          float shafts = smoothstep(.34, .98, uv.y) * (leftLight + rightLight * .55);
          color = vec3(.010, .0018, .0013) + (vec3(.17, .013, .006) * halo
            + vec3(.098, .038, .010) * flare + vec3(.062, .023, .006) * shafts) * uWake;
          color += pool(uv, vec2(.5, .275), vec2(.38, .035)) * vec3(.062, .027, .009) * uWake;
          // « … mais il a un problème »: the warm halo sinks, a cold light from above remains.
          color *= 1. - .72 * uTrouble;
          color += pool(uv, vec2(.5, .86), vec2(.26, .34)) * vec3(.020, .030, .042) * uTrouble;
        }
        float edge = smoothstep(.08, .60, uv.y) * (1. - .3 * smoothstep(.84, 1., uv.y));
        color *= .53 + .47 * edge;
        color += (grain(gl_FragCoord.xy + floor(uTime * 20.)) - .5) * .0018;
        gl_FragColor = vec4(max(color, 0.), 1.);
      }
    `,
  });
  return { mesh: screenMesh(material, -100), uniforms };
}

export function blackout() {
  const uniforms = { uOpacity: { value: 0 } };
  const mesh = screenMesh(new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    vertexShader: clipVertex,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      void main() { gl_FragColor = vec4(.009, .002, .0015, uOpacity); }
    `,
  }), 100);
  return { mesh, uniforms };
}

/** The lacquer reflects the warm pools of the softboxes and falls dark at each contact point. */
export function galleryFloor(spacing: number): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    uniforms: { uSpacing: { value: spacing } },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vFloor;
      void main() {
        vFloor = (modelMatrix * vec4(position, 1.)).xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uSpacing;
      varying vec2 vFloor;
      void main() {
        float slot = clamp(floor(vFloor.x / uSpacing + .5), 0., 2.);
        vec2 p = vec2(vFloor.x - slot * uSpacing, vFloor.y);
        float pool = exp(-dot(p * vec2(.57, .39), p * vec2(.57, .39)));
        float contact = smoothstep(.65, 1.73, length(p * vec2(.90, 1.05)));
        float sheen = exp(-p.x * p.x * 1.5) * exp(-abs(p.y - 1.9) * .85);
        vec3 color = vec3(.013, .002, .0015)
          + pool * contact * vec3(.082, .022, .010) + sheen * vec3(.053, .018, .006);
        float fade = smoothstep(-9., -1.35, vFloor.y) * (1. - smoothstep(6.5, 9.9, vFloor.y));
        gl_FragColor = vec4(color, fade);
      }
    `,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(75, 26), material);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(spacing, -1.04, -3);
  return floor;
}

export function softDisc(color: string, opacity: number, width: number, height: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity } },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2. - 1.;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float d = dot(vUv, vUv);
        float mask = exp(-6. * d) * (1. - smoothstep(.45, 1., d));
        gl_FragColor = vec4(uColor, mask * uOpacity);
      }
    `,
  }));
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}
