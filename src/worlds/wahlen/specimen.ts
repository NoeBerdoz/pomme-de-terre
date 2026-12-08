import * as THREE from 'three';

const paperShader = /* glsl */ `
  varying vec2 sheet;
  float grain(vec2 p) {
    vec3 v = fract(vec3(p.xyx) * 0.1031);
    v += dot(v, v.yzx + 33.33);
    return fract((v.x + v.y) * v.z);
  }
  void main() {
    vec2 p = sheet - 0.5;
    vec2 frame = abs(p);
    float margin = max(frame.x * 1.02, frame.y);
    float borders = 1.0 - smoothstep(0.0007, 0.0018, min(abs(margin - 0.436), abs(margin - 0.445)));
    float ticks = (1.0 - smoothstep(0.0004, 0.002, abs(fract(p.y * 29.0) - 0.5) / 29.0));
    ticks *= smoothstep(0.404, 0.408, frame.x) * (1.0 - smoothstep(0.423, 0.429, frame.x));
    ticks *= 1.0 - smoothstep(0.322, 0.402, frame.y);
    float fibre = grain(floor(sheet * vec2(1200.0, 1900.0)));
    float speck = grain(floor(sheet * vec2(88.0, 113.0)));
    float softEdge = smoothstep(0.22, 0.53, length(p));
    float wash = exp(-3.1 * dot(p + vec2(0.14, -0.15), p + vec2(0.14, -0.15)));
    vec3 tone = vec3(0.56, 0.43, 0.279) * (0.66 + 0.48 * wash + 0.12 * fibre);
    tone *= 1.0 - (softEdge * 0.42 + borders * 0.46 + ticks * 0.27);
    tone *= 1.0 - smoothstep(0.97, 1.0, speck) * (0.15 + 0.2 * softEdge);
    gl_FragColor = vec4(tone, 1.0);
  }`;

function pressedBotanical(source: THREE.Object3D) {
  const vertices: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const point = new THREE.Vector3();
  const ink = new THREE.Color();
  source.updateMatrixWorld(true);
  source.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    const { material, geometry, matrixWorld } = part;
    if (!(material instanceof THREE.MeshStandardMaterial)) return;
    const tint = material.color;
    // Warm paper illustration, with darker stems and highlights on the pale corollas.
    ink.setRGB(0.052 + tint.r * 0.4, 0.039 + tint.g * 0.32, 0.019 + tint.b * 0.26);
    const position = geometry.getAttribute('position');
    const first = vertices.length / 3;
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(matrixWorld);
      vertices.push(point.x, point.y, point.z);
      colors.push(ink.r, ink.g, ink.b);
    }
    const index = geometry.getIndex();
    for (let i = 0; i < (index?.count ?? position.count); i++) {
      indices.push(first + (index?.getX(i) ?? i));
    }
  });

  const geometry = new THREE.BufferGeometry()
    .setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
    .setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    .setIndex(indices);
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 engraving;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nengraving = position.xy;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 engraving;')
      .replace('#include <opaque_fragment>', `
        float hatch = sin((engraving.x + engraving.y * 0.69) * 3110.0);
        float cross = sin((engraving.x - engraving.y * 0.58) * 2690.0);
        outgoingLight *= 0.75 + 0.2 * smoothstep(-0.45, 0.15, hatch) + 0.14 * smoothstep(-0.7, 0.1, cross);
        #include <opaque_fragment>
      `);
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.scale.set(1.08, 0.90, 0.16);
  mesh.position.set(0, 0.365, 0.054);
  mesh.rotation.set(0, -0.13, -0.055);
  return mesh;
}

export function specimenFolio(source?: THREE.Object3D) {
  const folio = new THREE.Group();
  const table = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 3),
    new THREE.MeshBasicMaterial({ color: '#241910' }),
  );
  const mat = new THREE.Mesh(
    new THREE.PlaneGeometry(1.58, 1.02),
    new THREE.MeshBasicMaterial({ color: '#423222' }),
  );
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 0.93), new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      varying vec2 sheet;
      void main() {
        sheet = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: paperShader,
  }));
  table.position.set(0, 0.48, -0.12);
  mat.position.set(-0.013, 0.471, -0.015);
  sheet.position.y = 0.49;
  folio.add(table, mat, sheet);
  if (source) folio.add(pressedBotanical(source));
  return folio;
}
