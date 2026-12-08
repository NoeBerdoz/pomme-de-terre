import * as THREE from 'three';
import { ridge, valleySky } from './field';

/*
 * Step 4, beat s4-1697 « De la fleur à l'assiette »: a Swiss hillside around 1770–1816. A few
 * lodged wheat stalks (a failed harvest) fade away while a plough front opens the first regular
 * potato furrows up the slope and seedlings rise behind it: the geometry the Wahlen fields of 4.2
 * will take up. Everything follows two timeline values: `wheat` (1 → 0) and `plough` (0 → 1).
 */

const ROW = 2.2; // furrow spacing, metres
const SIZE = { x: 150, z: 120 };

// Height of the hillside: rising toward the back, with a soft shoulder and a hollow.
function height(x: number, z: number): number {
  return -z * 0.2 + 3.2 * Math.sin(x * 0.035 + 0.6) + 1.6 * Math.sin(z * 0.05 + x * 0.02);
}

const hillShaderParts = /* glsl */ `
  uniform float plough;
  float frontAt(vec2 p) {
    // The plough has worked from the left: a slanted front sweeping across the slope.
    return mix(-80.0, 85.0, plough) - (p.x + 0.35 * p.y);
  }
  float furrow(float x) {
    return 0.5 + 0.5 * cos(x * 6.28318 / ${ROW.toFixed(2)});
  }
`;

function hill(plough: THREE.Uniform<number>) {
  const geometry = new THREE.PlaneGeometry(SIZE.x, SIZE.z, 420, 120);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    position.setY(i, height(position.getX(i), position.getZ(i)));
  }
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ color: '#6f6a3e', roughness: 1 });
  material.customProgramCacheKey = () => 'wahlen-hillside';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.plough = plough;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec2 plot;\n${hillShaderParts}`)
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        plot = position.xz;
        float opened = smoothstep(0.0, 3.0, frontAt(plot));
        transformed.y += (furrow(plot.x) - 0.5) * 0.42 * opened;
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 plot;\n${hillShaderParts}
        float hillHash(vec2 p) {
          vec3 v = fract(vec3(p.xyx) * 0.1031);
          v += dot(v, v.yzx + 33.33);
          return fract((v.x + v.y) * v.z);
        }`)
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        float crossing = frontAt(plot);
        float opened = smoothstep(0.0, 3.0, crossing);
        float fresh = 1.0 - smoothstep(0.0, 9.0, crossing);
        float tuft = hillHash(floor(plot * 3.0));
        vec3 meadow = vec3(0.30, 0.31, 0.17) * (0.82 + 0.3 * tuft);
        float ridgeLight = furrow(plot.x);
        vec3 earth = mix(vec3(0.20, 0.13, 0.07), vec3(0.42, 0.30, 0.17), ridgeLight) * (1.0 + 0.5 * fresh);
        diffuseColor.rgb = mix(meadow, earth, opened);
      `);
  };
  return new THREE.Mesh(geometry, material);
}

/** Lodged wheat: thin stalks with heavy heads, flattened by rain, on the near meadow. */
function lodgedWheat(wheat: THREE.Uniform<number>) {
  const stalk = new THREE.CylinderGeometry(0.018, 0.03, 1.25, 5, 1);
  stalk.translate(0, 0.625, 0);
  const head = new THREE.SphereGeometry(0.075, 6, 5);
  head.scale(1, 2.6, 1);
  head.translate(0, 1.38, 0);
  const parts = [stalk, head].map((g) => g.toNonIndexed());
  const merged = new THREE.BufferGeometry();
  const positions: number[] = [];
  const normals: number[] = [];
  for (const g of parts) {
    positions.push(...(g.getAttribute('position').array as Float32Array));
    normals.push(...(g.getAttribute('normal').array as Float32Array));
  }
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));

  const count = 170;
  const seeds = new Float32Array(count);
  const material = new THREE.MeshStandardMaterial({ color: '#d8c084', roughness: 0.85 });
  material.customProgramCacheKey = () => 'wahlen-wheat';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.wheat = wheat;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float seed;\nuniform float wheat;')
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        float keep = smoothstep(seed * 0.9, seed * 0.9 + 0.1, wheat);
        transformed *= keep;
      `);
  };
  const mesh = new THREE.InstancedMesh(merged, material, count);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  let s = 77;
  const random = () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    // In the foreground, right of centre, where the plough comes last.
    const x = -12 + random() * 44;
    const z = -6 + random() * 22;
    dummy.position.set(x, height(x, z) - 0.05, z);
    // Lodged: knocked over toward the valley, each at its own angle.
    dummy.rotation.set(0.55 + random() * 0.55, random() * 0.9 - 0.2, (random() - 0.5) * 0.5, 'YXZ');
    dummy.scale.setScalar(2.6 + random() * 1.4);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, tint.setRGB(0.8 + random() * 0.25, 0.72 + random() * 0.2, 0.5 + random() * 0.15));
    seeds[i] = random();
  }
  merged.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 1));
  mesh.computeBoundingSphere();
  return mesh;
}

/** Seedlings on the furrow crests, rising just behind the plough front. */
function seedlings(template: THREE.Mesh | undefined, plough: THREE.Uniform<number>) {
  const geometry = template?.geometry ?? new THREE.ConeGeometry(0.15, 0.3, 6).translate(0, 0.15, 0);
  const material = new THREE.MeshStandardMaterial({
    color: '#637f30',
    emissive: '#4f5c2a',
    emissiveIntensity: 0.45,
    roughness: 0.88,
  });
  material.customProgramCacheKey = () => 'wahlen-seedlings';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.plough = plough;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${hillShaderParts}`)
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vec2 spot = instanceMatrix[3].xz;
        float growth = smoothstep(6.0, 22.0, frontAt(spot));
        transformed *= growth;
      `);
  };
  // Every third furrow crest (x on multiples of ROW): ~220 seedlings, ~310k triangles.
  const rows = 17;
  const perRow = 13;
  const mesh = new THREE.InstancedMesh(geometry, material, rows * perRow);
  const dummy = new THREE.Object3D();
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < perRow; k++) {
      const x = -57.2 + r * ROW * 3;
      const z = 28 - k * 4.6 + (r % 2) * 2.3;
      dummy.position.set(x, height(x, z) + 0.2, z);
      dummy.rotation.y = (r * 7 + k * 3) % 6.28;
      dummy.scale.setScalar(4.2 + ((r * 13 + k * 7) % 5) * 0.2);
      dummy.updateMatrix();
      mesh.setMatrixAt(r * perRow + k, dummy.matrix);
    }
  }
  mesh.computeBoundingSphere();
  return mesh;
}

export function swissHillside(sprout?: THREE.Mesh) {
  const group = new THREE.Group();
  const plough = new THREE.Uniform(0);
  const wheat = new THREE.Uniform(1);
  group.add(
    valleySky(),
    ridge(-150, '#a29777', 8, 2.6, 26),
    ridge(-95, '#7a7553', 3, 0.7, 14),
    hill(plough),
    lodgedWheat(wheat),
    seedlings(sprout, plough),
  );
  group.visible = false;
  return { group, plough, wheat };
}
