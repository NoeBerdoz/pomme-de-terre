import * as THREE from 'three';

type GrowthTiming = [phase: number, start: number, end: number, foliage: number];

const wiltColor = new THREE.Color('#af7230');

// Points on the `season` clock (0 → 8.65) where each phase starts. Step 3 settles one beat per
// phase: Floraison ends at `floraisonEnd`, Tubérisation at `tuberisationEnd`, Récolte at the end.
export const growthCues = { flowering: 0.4, tuberization: 3.5, harvest: 7.0 };
export const seasonMarks = { floraisonEnd: 3.3, tuberisationEnd: 6.75, end: 8.65 };
// Points on the `germination` clock: Dormance ends on the first germs, Levée on the shoots.
export const germinationMarks = { dormanceEnd: 2.6, leveeEnd: 4 };

// Part pivots in the GLB are at the bases of the stems, leaflets and stolons.
function timing(part: THREE.Object3D): GrowthTiming {
  const [kind, number] = part.name.split('_');
  const index = Number(number);
  const height = part.position.y;
  const offset = index % 4 * 0.1;

  switch (kind) {
    case 'mother': return [0, growthCues.tuberization + 0.5, growthCues.harvest + 0.08, 0];
    // Roots come with the Levée (germination > dormanceEnd), not while the mother sleeps.
    case 'root': return [1, 2.6 + offset, 3.7 + offset * 0.3, 0];
    case 'stem':
      if (height < 0) return [2, 1.12 + offset * 1.9, 3.48 + offset, 0.38];
      // The last three segments of each stem hold its flowers (3.2: they wither with them).
      if ((index - 1) % 9 >= 6) return [3.2, 0.22 + offset * 0.14, 0.55 + offset * 0.14, 0.48];
      return [3, height * 2.5 - 0.12, height * 2.5 + 0.42, 0.48];
    case 'leaf':
      if ([1, 2, 26, 27].includes(index)) return [5, height * 3, height * 3 + 0.48, 1];
      return [3, height * 3 + offset, height * 3 + offset + 0.48, 1];
    case 'flower': {
      const start = growthCues.flowering + (height - 0.4) * 0.36 + offset * 0.3;
      return [4, start, start + 0.55, 0];
    }
    case 'stolon': {
      const start = growthCues.tuberization + offset * 0.65;
      return [6, start, start + 0.73, 0];
    }
    case 'tuber': {
      const start = growthCues.tuberization + 0.62 + offset * 0.65;
      // 7: lifted onto the bank at harvest; 8: stays in the cut.
      return [[7, 9].includes(index) ? 7 : 8, start, start + 1.62, 0];
    }
    default: return [3, 0, 0.01, 0];
  }
}

function plantGeometry(source: THREE.Object3D, animated: boolean): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const pivots: number[] = [];
  const phases: number[] = [];
  const indices: number[] = [];
  const point = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const pivot = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();

  source.updateMatrixWorld(true);
  for (const part of source.children) {
    const berry = part.name.startsWith('berry_');
    const basalStem = /^stem_(01|10|19|28)$/.test(part.name);
    if (animated ? berry : part.position.y < 0 && !basalStem) continue;
    part.getWorldPosition(pivot);
    const phase = timing(part);
    part.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const { geometry, material, matrixWorld } = object;
      if (!(material instanceof THREE.MeshStandardMaterial)) return;
      const position = geometry.getAttribute('position');
      const surfaceNormal = geometry.getAttribute('normal');
      const first = positions.length / 3;
      const { r, g, b } = material.color;
      const tint = berry ? [r, g * 1.68, b * 1.03] : [r, g, b];
      normalMatrix.getNormalMatrix(matrixWorld);
      for (let i = 0; i < position.count; i++) {
        point.fromBufferAttribute(position, i).applyMatrix4(matrixWorld);
        if (berry) point.lerp(pivot, -0.68);
        normal.fromBufferAttribute(surfaceNormal, i).applyNormalMatrix(normalMatrix);
        positions.push(point.x, point.y, point.z);
        normals.push(normal.x, normal.y, normal.z);
        colors.push(...tint);
        if (animated) {
          pivots.push(pivot.x, pivot.y, pivot.z);
          phases.push(...phase);
        }
      }
      const index = geometry.getIndex();
      for (let i = 0; i < (index?.count ?? position.count); i++) {
        indices.push(first + (index?.getX(i) ?? i));
      }
    });
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  if (animated) {
    geometry.setAttribute('partPivot', new THREE.Float32BufferAttribute(pivots, 3));
    geometry.setAttribute('partTiming', new THREE.Float32BufferAttribute(phases, 4));
  }
  geometry.setIndex(indices);
  return geometry;
}

export function botanicalCanopy(source: THREE.Object3D): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: 0.74,
  });
  return new THREE.Mesh(plantGeometry(source, false), material);
}

/** Bake the separate pivots and growth windows into one indexed mesh for the timelapse. */
export function growingPlant(source: THREE.Object3D) {
  const geometry = plantGeometry(source, true);
  const germination = { value: 0 };
  const season = { value: 0 };
  const time = { value: 0 };
  /** 0 → 1: the swelling tubers glow softly (Tubérisation), to point the eye at them. */
  const tuberGlow = { value: 0 };
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: 0.8,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      germination, season, plantTime: time, tuberGlow, wiltColor: { value: wiltColor },
      harvestCue: { value: growthCues.harvest },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `
        #include <common>
        attribute vec3 partPivot;
        attribute vec4 partTiming;
        uniform float germination;
        uniform float season;
        uniform float plantTime;
        uniform vec3 wiltColor;
        uniform float harvestCue;
        uniform float tuberGlow;
        varying float vTuberGlow;
        vec2 turnCorolla(vec2 yz) {
          return mat2(0.63, 0.7766, -0.7766, 0.63) * yz;
        }
      `)
      .replace('#include <beginnormal_vertex>', `
        #include <beginnormal_vertex>
        bool isFlower = partTiming.x > 3.5 && partTiming.x < 4.5;
        if (isFlower) objectNormal.yz = turnCorolla(objectNormal.yz);
      `)
      .replace('#include <color_vertex>', `
        #include <color_vertex>
        float wilt = smoothstep(harvestCue, harvestCue + 1.10, season);
        vColor.rgb = mix(vColor.rgb, wiltColor * (0.67 + vColor.g), wilt * partTiming.w);
        if (partTiming.x < 0.5) vColor.rgb *= 1.0 - 0.46 * wilt;
        if (partTiming.x > 1.5 && partTiming.x < 2.5) {
          float shootTip = smoothstep(0.0, 0.23, position.y);
          vColor.rgb *= 1.0 + 0.62 * shootTip * (1.0 - smoothstep(0.0, 0.6, season));
        }
        if (partTiming.x > 0.5 && partTiming.x < 1.5) vColor.rgb *= 0.73;
        if (partTiming.x > 3.5 && partTiming.x < 4.5) vColor.rgb *= 1.5;
        if (partTiming.x > 5.5 && partTiming.x < 6.5) vColor.rgb *= vec3(2.05, 1.43, 0.68);
        // Stolon tips and new tubers breathe a warm glow while they swell.
        float swelling = partTiming.x > 5.5 ? 1.0 : 0.0;
        vTuberGlow = swelling * tuberGlow * (0.72 + 0.28 * sin(plantTime * 2.3 + partPivot.x * 9.0));
      `)
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        float clock = partTiming.x < 2.5 ? germination : season;
        float progress = smoothstep(partTiming.y, partTiming.z, clock);
        vec3 scale = vec3(progress);
        if (partTiming.x < 0.5) {
          float spent = smoothstep(partTiming.y, partTiming.z, season);
          scale = mix(vec3(1.0), vec3(0.67, 0.45, 0.71), spent);
        } else if (partTiming.x > 1.5 && partTiming.x < 2.5) {
          scale = progress * vec3(0.275, 0.314, 0.275);
          scale = mix(scale, vec3(1.0), smoothstep(0.0, 0.42, season));
        } else if (isFlower) {
          scale *= 1.73 * (1.0 - 0.95 * smoothstep(4.2, 6.1, season));
        } else if (abs(partTiming.x - 3.2) < 0.05) {
          // Once the flowers drop, their bare stalks wither too (they would poke into the text band).
          scale *= 1.0 - smoothstep(4.4, 6.3, season);
        }
        if (partTiming.x > 4.5 && partTiming.x < 5.5) {
          float bud = smoothstep(2.75, 3.85, germination) * 0.38;
          vec3 emerged = vec3(partPivot.x * 0.47, partPivot.y * 0.70, partPivot.z * 0.47);
          transformed = mix(emerged, partPivot, progress) + (position - partPivot) * mix(bud, 1.0, progress);
          vColor.rgb *= 1.0 + 0.76 * (1.0 - progress);
        } else {
          vec3 offset = (position - partPivot) * scale;
          if (isFlower) offset.yz = turnCorolla(offset.yz);
          transformed = partPivot + offset;
        }
        // Once the flowers drop, the bare tops of the main stems (above the foliage) wither back.
        if (partTiming.x > 1.5 && partTiming.x < 2.5 && transformed.y > 0.43) {
          transformed.y = 0.43 + (transformed.y - 0.43) * (1.0 - 0.8 * smoothstep(4.4, 6.3, season));
        }
        // Two mature potatoes are lifted from the cut and placed on its grassy shoulders.
        if (partTiming.x > 6.5 && partTiming.x < 7.5) {
          float side = sign(partPivot.x);
          float stagger = side > 0.0 ? 0.12 : 0.0;
          float lift = smoothstep(harvestCue + stagger, harvestCue + 1.43 + stagger, season);
          vec3 bank = vec3(side * 0.391, 0.032, 0.16);
          transformed += (bank - partPivot) * lift + (position - partPivot) * lift * 0.13;
          transformed.y += sin(lift * PI) * 0.19;
        }
        float height = max(0.0, transformed.y);
        float lean = height * height * wilt;
        transformed.x += lean * 0.46 + sin(plantTime * 1.18 + 2.7 * height) * height * 0.013;
        transformed.z += lean * 0.31;
        transformed.y -= lean * 0.51 + max(0.0, partPivot.y - transformed.y) * 0.32 * wilt;
        if (partTiming.w > 0.95) transformed.y -= wilt * abs(position.x - partPivot.x) * progress * 0.52;
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `
        #include <common>
        varying float vTuberGlow;
      `)
      .replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.6, 0.28) * 0.5 * vTuberGlow;
      `);
  };

  return { mesh: new THREE.Mesh(geometry, material), germination, season, time, tuberGlow };
}
