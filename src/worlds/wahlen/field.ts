import * as THREE from 'three';
import { deepClone } from '../../shared/props';

const sweep = /* glsl */ `
  float ploughFace(vec2 p) {
    return p.x + 0.76 * sin(p.y * 0.79) + 0.31 * sin(p.y * 2.47);
  }
`;

function preparePlot(object: THREE.Object3D, front: THREE.Uniform<number>, earth: boolean) {
  object.traverse((part) => {
    if (!(part instanceof THREE.Mesh) || !(part.material instanceof THREE.MeshStandardMaterial)) return;
    const material = part.material;
    if (!earth) material.color.set('#c7e69d');
    material.customProgramCacheKey = () => earth ? 'wahlen-furrows' : 'wahlen-pitch';
    material.onBeforeCompile = (shader) => {
      shader.uniforms.ploughFront = front;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 plot;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nplot = position.xz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `
          #include <common>
          uniform float ploughFront;
          varying vec2 plot;
          ${sweep}
        `)
        .replace('#include <color_fragment>', `
          #include <color_fragment>
          float crossing = ploughFront - ploughFace(plot);
          if (${earth ? 'crossing < 0.0' : 'crossing >= 0.0'}) discard;
          ${earth ? `
            float ridges = 0.82 + 0.15 * sin((plot.y + 32.5) * 7.346) + 0.08 * sin(4.0 * plot.x + 3.0 * plot.y);
            float churn = 1.0 - smoothstep(0.0, 2.2, crossing);
            diffuseColor.rgb *= ridges * (1.0 + 1.03 * churn);
          ` : `
            diffuseColor.rgb *= 0.99 + 0.21 * (1.0 - smoothstep(0.0, 1.8, -crossing));
          `}
        `);
    };
  });
}

function rowsOfSprouts(template: THREE.Mesh, front: THREE.Uniform<number>) {
  const rows = 16;
  const columns = 13;
  const material = new THREE.MeshStandardMaterial({
    color: '#637f30',
    emissive: '#677437',
    emissiveIntensity: 0.52,
    roughness: 0.88,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.ploughFront = front;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `
        #include <common>
        uniform float ploughFront;
        ${sweep}
      `)
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vec2 plot = instanceMatrix[3].xz;
        float delay = 6.3 + 2.1 * sin(plot.y * 0.7);
        float growth = smoothstep(delay, delay + 14.0, ploughFront - ploughFace(plot));
        float overshoot = 1.0 + sin(growth * 3.14159) * 0.34;
        transformed *= vec3(growth, growth * overshoot, growth);
        transformed.x += transformed.y * sin(growth * 6.28 + plot.x) * 0.31 * (1.0 - growth);
      `);
  };

  const instances = new THREE.InstancedMesh(template.geometry, material, rows * columns);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const index = row * columns + column;
      const variation = (Math.sin(17.9 * index) + 1) * 0.5;
      const x = -46.8 + column * 7.7 + (variation - 0.5) * 0.57;
      // These are actual crests of the modeled furrows.
      const z = -32.5 + (8 + row * 9) * (65 / 152);
      dummy.position.set(x, 0.19, z);
      dummy.rotation.y = variation * 6.28;
      dummy.scale.setScalar(5.7 + 1.35 * variation + row * 0.082);
      dummy.updateMatrix();
      instances.setMatrixAt(index, dummy.matrix);
      instances.setColorAt(index, tint.setRGB(0.74 + 0.25 * variation, 0.78 + 0.2 * variation, 0.63 + 0.36 * variation));
    }
  }
  instances.computeBoundingSphere();
  return instances;
}

function flyingSoil(front: THREE.Uniform<number>, density: THREE.Uniform<number>, dpr: THREE.Uniform<number>) {
  const values: number[] = [];
  for (let i = 0; i < 850; i++) {
    values.push((Math.sin(i * 78.12) + 1) * 0.5, (Math.sin(i * 2.437) + 1) * 0.5, i / 850);
  }
  const geometry = new THREE.BufferGeometry()
    .setAttribute('position', new THREE.Float32BufferAttribute(values, 3));
  const material = new THREE.ShaderMaterial({
    uniforms: { front, density, dpr },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float front, density, dpr;
      varying float opacity, brightness;
      void main() {
        float travel = fract((front + 55.0) * (0.066 + position.x * 0.09) + position.y);
        float z = (position.z - 0.5) * 65.0;
        float lift = 4.0 * travel * (1.0 - travel);
        float x = front - 8.8 * travel + sin(position.y * 7.0) * 2.0;
        float y = lift * (0.3 + position.x * position.x * 2.65);
        z += sin(position.x * 21.0) * travel * 2.3;
        vec4 view = modelViewMatrix * vec4(x, y, z, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp((160.0 + position.y * 250.0) / max(45.0, -view.z), 1.1, 6.7) * dpr;
        opacity = density * (0.08 + lift * 0.41) * smoothstep(-51.0, -48.0, x) * (1.0 - smoothstep(49.0, 50.0, x));
        brightness = position.x;
      }`,
    fragmentShader: /* glsl */ `
      varying float opacity, brightness;
      void main() {
        vec2 uv = gl_PointCoord * 2.0 - 1.0;
        float edge = 1.0 - smoothstep(0.12, 1.0, dot(uv, uv));
        vec3 soil = mix(vec3(0.18, 0.097, 0.038), vec3(0.65, 0.44, 0.23), brightness);
        gl_FragColor = vec4(soil, opacity * edge);
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return points;
}

export function ridge(depth: number, palette: string, layers: number, offset: number, height: number) {
  const geometry = new THREE.BufferGeometry();
  const vertices: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= 102; i++) {
    const x = (i - 51) * 4.9;
    const upper = Math.sin(i * 0.128 + offset) * 0.54 + Math.sin(i * 0.32 - offset) * 0.26;
    const teeth = Math.abs(Math.sin(i * 0.55 + offset)) * 0.17 + Math.sin(i * 2.1) * 0.042;
    const outline = Math.max(0.15, 0.66 + upper + teeth);
    vertices.push(x, -10, depth, x, outline * height + layers, depth - 6 * Math.cos(i * 0.19));
    if (i > 0) {
      const top = vertices.length / 3 - 1;
      indices.push(top - 3, top - 1, top - 2, top - 2, top - 1, top);
    }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: palette, side: THREE.DoubleSide, fog: false }));
}

export function valleySky() {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 frameUv;
      void main() {
        frameUv = position.xy * 0.5 + 0.5;
        gl_Position = vec4(position.xy, 0.999, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 frameUv;
      void main() {
        vec2 p = frameUv - vec2(0.27, 0.72);
        float haze = exp(-6.0 * dot(p * vec2(1.22, 0.85), p));
        float clouds = sin(32.0 * frameUv.y + 2.7 * sin(frameUv.x * 6.21));
        clouds += 0.23 * sin(90.0 * frameUv.y + 12.0 * frameUv.x);
        vec3 sky = mix(vec3(0.19, 0.175, 0.114), vec3(0.63, 0.56, 0.42), haze);
        sky *= 0.87 + 0.068 * clouds;
        gl_FragColor = vec4(sky, 1.0);
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

export function footballValley(source?: THREE.Object3D) {
  const group = new THREE.Group();
  group.add(valleySky(), ridge(-173, '#a29777', 6, 1.9, 22), ridge(-112, '#767352', 3, 0.1, 16));
  const valleyFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(960, 900),
    new THREE.MeshStandardMaterial({ color: '#4e4d30', roughness: 1 }),
  );
  valleyFloor.rotation.x = -Math.PI / 2;
  valleyFloor.position.set(0, -1.76, -198);
  group.add(valleyFloor);

  const front = new THREE.Uniform(-56);
  const density = new THREE.Uniform(0);
  const dpr = new THREE.Uniform(1);
  const dust = flyingSoil(front, density, dpr);
  group.add(dust);

  const field = source && deepClone(source);
  const pitch = field?.getObjectByName('pitch');
  const furrows = field?.getObjectByName('furrows');
  const sprout = field?.getObjectByName('potato_sprout');
  let rows: THREE.InstancedMesh | undefined;
  if (field) {
    field.traverse((part) => {
      if (!(part instanceof THREE.Mesh) || !(part.material instanceof THREE.MeshStandardMaterial)) return;
      if (part.name.startsWith('Alpine')) part.material.color.multiplyScalar(0.62);
      if (part.name.startsWith('Field embankment')) {
        part.scale.set(1.26, 1, 1.19);
        part.position.y -= 0.17;
        part.material.color.multiplyScalar(0.63);
      }
    });
    group.add(field);
  }
  if (pitch) preparePlot(pitch, front, false);
  if (furrows) preparePlot(furrows, front, true);
  if (sprout instanceof THREE.Mesh) {
    sprout.removeFromParent();
    rows = rowsOfSprouts(sprout, front);
    group.add(rows);
  }

  return {
    group, front, density, dpr,
    update() {
      if (pitch) pitch.visible = front.value < 52;
      if (furrows) furrows.visible = front.value > -51;
      if (rows) rows.visible = front.value > -45;
      dust.visible = density.value > 0;
    },
  };
}
