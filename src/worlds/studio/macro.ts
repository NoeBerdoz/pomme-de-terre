import * as THREE from 'three';
import type { AssetLibrary } from '../../core/assets';
import { chip, potato } from '../../shared/props';
import { particles } from './particles';
import { light, noTransmission, standardMaterials } from './stage';

function sheetGeometry(offset: number): THREE.BufferGeometry {
  const columns = 108;
  const rows = 15;
  const points: number[] = [];
  const uv: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= columns; i++) {
    const u = i / columns;
    const theta = -.17 + u * 4.78 + offset;
    const rise = Math.pow(Math.max(0, Math.sin(Math.PI * u)), 1.35);
    for (let j = 0; j <= rows; j++) {
      const v = j / rows;
      const rim = v * v;
      const perturbation = Math.sin(u * 36 + v * 6) * .062 + Math.sin(u * 61 - v * 7) * .037;
      const curl = .49 * Math.sin(v * Math.PI * .92) * (rise + .32);
      const radius = 1.35 + v * .37 + curl + perturbation * rim;
      const x = (radius + .28) * Math.cos(theta) - .11;
      const z = radius * Math.sin(theta) * .56 + .06;
      const y = -.79 + rise * (.70 + v * 1.36) - .22 * Math.sin(u * 9)
        + perturbation * (.3 + rim * 2.0) + offset * .36;
      points.push(x, y, z);
      uv.push(u, v);
      if (i === columns || j === rows) continue;
      const a = i * (rows + 1) + j;
      const b = a + rows + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function waterSheet(offset: number) {
  const uniforms = { uTime: { value: 0 }, uProgress: { value: 0 }, uDensity: { value: offset === 0 ? 1 : .52 } };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vEye;
      void main() {
        vUv = uv;
        vec3 p = position;
        float breath = sin(uv.x * 26. - uv.y * 11. - uTime * 2.0);
        p.y += breath * (.025 + .035 * uv.y);
        p.y *= .48 + uProgress * .52;
        p.xz *= .71 + uProgress * .29;
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        vNormal = normalize(normalMatrix * normal);
        vEye = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      uniform float uDensity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vEye;

      float flow(vec2 p) {
        return sin(p.x * 155. + p.y * 15. + .62 * sin(p.y * 25. + p.x * 27.))
          * sin(p.x * 78. - p.y * 22. + .9 * cos(p.y * 11. - p.x * 18.));
      }

      void main() {
        vec2 uv = vUv;
        vec3 n = normalize(vNormal) * (gl_FrontFacing ? 1. : -1.);
        vec3 view = normalize(vEye);
        float wave = flow(uv + vec2(sin(uTime * .6 + uv.y * 2.) * .016, -uTime * .065));
        n = normalize(n + vec3(.13 * wave, .15 * sin(uv.x * 22. - uv.y * 7. - uTime), 0.));
        float fresnel = pow(1. - abs(dot(n, view)), 2.2);
        float diff = abs(dot(n, normalize(vec3(-.55, .66, .6))));
        float softbox = pow(diff, 12.) * .65 + pow(abs(dot(n, normalize(vec3(.73, .41, -.54)))), 18.) * .62;
        float thread = pow(max(0., wave), 7.);
        float rim = smoothstep(.79, .994, uv.y);
        float breakUp = .53 + .47 * sin(uv.x * 119. + sin(uv.x * 87.) * 2.3);
        float ends = smoothstep(0., .12, uv.x) * (1. - smoothstep(.88, 1., uv.x));
        float edge = smoothstep(0., .11, uv.y) * (1. - smoothstep(.96, 1., uv.y) * (.35 + .59 * breakUp));
        float reveal = smoothstep(.08, .40, uProgress) * smoothstep(.0, .17, uProgress - uv.x * .29);
        vec3 color = vec3(.023, .115, .19) + vec3(.17, .51, .70) * fresnel;
        color += vec3(.78, 1.33, 1.56) * (softbox * .72 + thread * (.17 + .33 * fresnel));
        color += rim * vec3(.17, .44, .61);
        float alpha = (.17 + fresnel * .34 + softbox * .19 + thread * .12 + rim * .24);
        gl_FragColor = vec4(color, alpha * edge * ends * reveal * uDensity);
      }
    `,
  });
  return { mesh: new THREE.Mesh(sheetGeometry(offset), material), uniforms };
}

const translucentWater = new THREE.SphereGeometry(1, 26, 16);

export function washSet(assets: AssetLibrary) {
  const group = new THREE.Group();
  const tuber = potato(assets);
  tuber.scale.setScalar(37);
  const causticTime = { value: 0 };
  const wetness = { value: 0 };
  standardMaterials(tuber).forEach((material) => {
    material.roughness = .33;
    material.envMapIntensity = .88;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uCausticTime = causticTime;
      shader.uniforms.uWetness = wetness;
      shader.vertexShader = 'varying vec3 vSkin;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nvSkin = position;',
      );
      shader.fragmentShader = 'varying vec3 vSkin;\nuniform float uCausticTime;\nuniform float uWetness;\n'
        + shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          vec2 q = vSkin.xy * 340.;
          float ridge = sin(q.x * .88 + q.y * 1.14 + sin(q.y * .64 + uCausticTime * 1.13) * 1.81);
          float fold = sin(q.x * 1.17 - q.y * .42 + cos(q.x * .51 - uCausticTime * .92));
          float caustic = pow(max(ridge * fold, 0.), 7.) * (1. - smoothstep(-.006, .026, vSkin.y));
          totalEmissiveRadiance += vec3(.071, .24, .26) * caustic * uWetness;`,
        );
    };
  });
  group.add(tuber);

  const sheets = [waterSheet(0), waterSheet(-.58)];
  sheets[1].mesh.scale.set(1.27, .61, 1.36);
  sheets[1].mesh.position.set(.15, -.18, .20);
  sheets[0].mesh.renderOrder = 3;
  sheets[1].mesh.renderOrder = 4;
  group.add(...sheets.map(({ mesh }) => mesh));

  const waterMaterial = new THREE.MeshPhysicalMaterial({
    color: '#9beaf4',
    metalness: .63,
    roughness: .085,
    clearcoat: 1,
    transparent: true,
    opacity: .53,
    depthWrite: false,
  });
  const beads = new THREE.InstancedMesh(translucentWater, waterMaterial, 14);
  beads.frustumCulled = false;
  beads.renderOrder = 5;
  const dummy = new THREE.Object3D();
  group.add(beads);

  const droplets = particles(196, 706, 'spray', 'water', (random, index) => {
    const side = index % 3 === 0 ? -1 : 1;
    const origin = new THREE.Vector3((random() - .5) * 2.1, -.66 + random() * .61, (random() - .48) * 1.59);
    const flight = .33 + Math.sqrt(random()) * 2.35;
    return {
      origin,
      destination: origin.clone().add(new THREE.Vector3(side * flight, random() * 1.75 - .15, (random() - .40) * 2.42)),
      diameter: .025 + Math.pow(random(), 3.5) * .105,
      delay: .19 + random() * .48,
    };
  });
  droplets.mesh.renderOrder = 6;
  group.add(droplets.mesh);
  light(group, '#d7f5ff', 2.2, [-4, 6, 3]);
  light(group, '#97dfff', 2.92, [1.0, 2.8, -4.6]);
  light(group, '#ffce99', .75, [4, .64, 2.8]);
  group.add(new THREE.HemisphereLight('#dbf6ff', '#254462', .47));

  function update(time: number, progress: number): void {
    causticTime.value = time;
    wetness.value = THREE.MathUtils.smoothstep(progress, .24, .72);
    const plunge = 1 - Math.pow(1 - progress, 2.6);
    const impact = Math.sin(plunge * Math.PI);
    tuber.position.set(-.53 * (1 - plunge), 1.5 - 1.68 * plunge - impact * .33, -.42 * (1 - plunge));
    tuber.rotation.set(.23 + plunge * .31, -.48 + plunge * .72, -.55 + plunge * .49 + Math.sin(time * .90) * .018);
    for (const sheet of sheets) {
      sheet.uniforms.uTime.value = time;
      sheet.uniforms.uProgress.value = progress;
      sheet.mesh.rotation.y = (progress - 1) * -.51 + Math.sin(time * .7) * .025;
    }
    droplets.uniforms.uProgress.value = progress;
    droplets.uniforms.uOpacity.value = .94;
    beads.visible = progress > .27;
    if (!beads.visible) return;
    for (let i = 0; i < beads.count; i++) {
      const a = i * 2.39996;
      const t = (i + 1) / beads.count;
      const amount = THREE.MathUtils.smoothstep(progress, .26 + t * .18, .83);
      const radius = .035 + .046 * (1 - t);
      dummy.position.set(
        Math.cos(a) * (1.47 + t * 1.3) * amount,
        -.7 + (1.02 + Math.sin(a) * .61 + t * .77) * amount + Math.cos(time * 1.7 + a) * .037,
        .55 + Math.sin(a) * amount * 1.36,
      );
      dummy.scale.set(radius * amount * .68, radius * amount * 1.22, radius * amount * .76);
      dummy.rotation.set(a, t, -a);
      dummy.updateMatrix();
      beads.setMatrixAt(i, dummy.matrix);
    }
    beads.instanceMatrix.needsUpdate = true;
  }

  return { group, droplets, update };
}

function sliceGeometry(): THREE.BufferGeometry {
  const outline = new THREE.Shape();
  for (let i = 0; i <= 80; i++) {
    const a = i / 80 * Math.PI * 2;
    const r = 1 + .047 * Math.cos(a * 3 + .35) + .034 * Math.sin(a * 5 + 1.2) + .018 * Math.sin(a * 8);
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r * .81;
    if (i === 0) outline.moveTo(x, y);
    else outline.lineTo(x, y);
  }
  outline.closePath();
  // Drawn thinner than a true 1 mm at the potato's 37× scale: on screen it must read as a chip-thin
  // sheet under the giant « 1 mm », not as a biscuit. A narrow bevel keeps the rim catching light.
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: .005, bevelThickness: .0025, bevelSize: .007, bevelSegments: 2, steps: 1,
  });
  geometry.translate(0, 0, -.0025);

  const positions = geometry.getAttribute('position');
  const colors: number[] = [];
  const center = new THREE.Color('#efd294');
  const edge = new THREE.Color(1.55, 1.38, 1.0); // over 1: light passing through the sliver
  const cap = .005; // half the depth plus the bevel thickness
  const shade = new THREE.Color();
  for (let i = 0; i < positions.count; i++) {
    // Cap vertices (both faces) carry the flesh colour; the rim and bevel between them a pale,
    // light-filled skin line, so the edge reads as a translucent sliver rather than a thick crust.
    const rim = Math.abs(positions.getZ(i)) < cap - 1e-4 ? 1 : 0;
    shade.copy(center).lerp(edge, rim).toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

function chromeBlade(): THREE.Group {
  const group = new THREE.Group();
  const profile = new THREE.Shape();
  profile.moveTo(-1.58, -.25);
  profile.quadraticCurveTo(-1.86, -.16, -1.89, .14);
  profile.quadraticCurveTo(-1.74, .51, -1.32, .55);
  profile.lineTo(1.77, .47);
  profile.lineTo(1.79, -.18);
  profile.quadraticCurveTo(.2, -.36, -1.58, -.25);

  const finish = new THREE.MeshStandardMaterial({ color: '#c9d9e1', metalness: .89, roughness: .16, envMapIntensity: 1.42 });
  const sliver = new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: .68, roughness: .20, envMapIntensity: 1.48 });
  const blade = new THREE.Mesh(new THREE.ExtrudeGeometry(profile, {
    bevelEnabled: true, bevelThickness: .023, bevelSize: .032, bevelSegments: 3, depth: .07,
  }), [finish, sliver]);
  group.add(blade);
  return group;
}

export function sliceSet(assets: AssetLibrary) {
  const group = new THREE.Group();
  const whole = potato(assets);
  whole.scale.setScalar(37);
  whole.position.set(0, -.02, 0);
  whole.rotation.set(.34, .18, -.10);
  standardMaterials(whole);
  const blade = chromeBlade();
  group.add(whole, blade);

  const cutMaterial = new THREE.MeshPhysicalMaterial({
    color: '#ffefcb', vertexColors: true, roughness: .47, clearcoat: .32, clearcoatRoughness: .36,
  });
  cutMaterial.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec2 vFlesh;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvFlesh = position.xy;',
    );
    shader.fragmentShader = 'varying vec2 vFlesh;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float marble = sin(length(vFlesh * vec2(1.1, 1.4) + vec2(.13, .08)) * 20.
        + 1.3 * sin(vFlesh.y * 12.) + .8 * cos(vFlesh.x * 12.));
      float pores = sin(vFlesh.x * 154. + vFlesh.y * 56.) * sin(vFlesh.y * 93. - vFlesh.x * 67.);
      diffuseColor.rgb *= .94 + .034 * marble + .046 * pores;`,
    );
  };
  const slices = new THREE.InstancedMesh(sliceGeometry(), cutMaterial, 12);
  slices.frustumCulled = false;
  group.add(slices);
  const dummy = new THREE.Object3D();
  light(group, '#fff3e2', 2.05, [-2.4, 5.8, 3.8]);
  light(group, '#bcdfff', 3.15, [3.1, 3.1, -4.4]);
  const flash = new THREE.PointLight('#e6f7ff', 0, 8, 2);
  flash.position.set(1.3, 1.18, 2.5);
  group.add(flash, new THREE.HemisphereLight('#ffdcb6', '#284258', .43));

  function update(time: number, sweep: number, separation: number): void {
    whole.visible = separation < .025;
    slices.visible = !whole.visible;
    blade.visible = sweep < .99;
    blade.position.set(2.14 - sweep * 4.44, 1.45 - sweep * 3.66, .92 + sweep * .42);
    blade.rotation.set(-.25 + .67 * sweep, -.44 + sweep * .58, -.59 - .12 * sweep);
    flash.intensity = Math.pow(Math.sin(sweep * Math.PI), 7) * 33;

    if (!slices.visible) return;
    for (let i = 0; i < slices.count; i++) {
      const u = i / (slices.count - 1);
      const f = u - .5;
      const spread = THREE.MathUtils.smoothstep(separation, u * .12, .99);
      const width = .71 + .32 * Math.sin((u * .81 + .12) * Math.PI);
      dummy.position.set(
        f * (.46 + 5.32 * spread),
        spread * (-.11 + .44 * Math.sin(u * Math.PI) - f * .55 + .037 * Math.sin(time * 1.3 + i)),
        spread * (.53 - .73 * u + .45 * Math.sin(u * 4.4)),
      );
      dummy.scale.set(width * (1.10 + u * .08), width * 1.03, 1);
      dummy.rotation.set(
        .14 + spread * (.36 - u * .56),
        1.43 - spread * (2.01 - u * 1.28),
        -.05 + spread * (.56 - u * 1.22),
      );
      dummy.updateMatrix();
      slices.setMatrixAt(i, dummy.matrix);
    }
    slices.instanceMatrix.needsUpdate = true;
  }

  return { group, update };
}

function oilSurface() {
  const time = { value: 0 };
  const strength = { value: 1 };
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: time, uStrength: strength },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vOil;
      void main() {
        vOil = position.xy;
        vec3 p = position;
        p.z += .026 * sin(length(p.xy) * 12. - uTime * 5.);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uStrength;
      varying vec2 vOil;
      void main() {
        float radius = length(vOil * vec2(.62, .94));
        float edge = 1. - smoothstep(.35, 1.8, radius);
        float displacement = .093 * sin(vOil.x * 11. + vOil.y * 4. + uTime * 2.4);
        float rings = pow(max(0., sin((radius + displacement) * 25. - uTime * 5.)), 12.);
        vec3 color = vec3(.47, .18, .018) + vec3(1.66, .88, .17) * rings;
        gl_FragColor = vec4(color, edge * (.19 + rings * .41) * uStrength);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(6.7, 4.6, 28, 22), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(.13, -.34, .15);
  mesh.renderOrder = 2;
  return { mesh, time, strength };
}

export function frySet(assets: AssetLibrary) {
  const group = new THREE.Group();
  const hero = new THREE.Group();
  const plain = chip(assets, 'chip_plain');
  const paprika = chip(assets);
  noTransmission(plain);
  const seasoning = { value: 0 };
  const paprikaMap = standardMaterials(paprika).find((material) => material.map)?.map;
  for (const material of standardMaterials(plain)) {
    if (!material.map || !paprikaMap) continue;
    material.roughness = .47;
    material.envMapIntensity = .79;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uPaprika = { value: paprikaMap };
      shader.uniforms.uSeasoning = seasoning;
      shader.fragmentShader = 'uniform sampler2D uPaprika;\nuniform float uSeasoning;\n' +
        shader.fragmentShader.replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          vec3 coating = texture2D(uPaprika, vMapUv).rgb;
          diffuseColor.rgb = mix(diffuseColor.rgb, coating, uSeasoning);`,
        );
    };
  }
  hero.add(plain);
  group.add(hero);
  hero.scale.setScalar(74);
  hero.rotation.set(1.09, -.15, .15);
  hero.position.set(.20, .08, .08);
  hero.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  const forward = new THREE.Vector3(0, 0, -1);

  const oil = particles(170, 314, 'rising', 'oil', (random) => {
    const x = (random() - .5) * 7.3;
    const z = (random() - .5) * 4.8;
    return {
      origin: new THREE.Vector3(x, -1.8 - random(), z),
      destination: new THREE.Vector3(x + (random() - .5) * 1.4, .51 + random() * 1.6, z + .41),
      diameter: .029 + Math.pow(random(), 3) * .25,
      delay: random(),
    };
  });
  const spice = particles(340, 1960, 'seasoning', 'spice', (random, index) => {
    const landing = new THREE.Vector3();
    let hit: THREE.Intersection | undefined;
    for (let attempt = 0; attempt < 6; attempt++) {
      landing.set(.20 + (random() - .5) * 3.82, .08 + (random() - .5) * 2.35, .04);
      ray.set(new THREE.Vector3(landing.x, landing.y, 4), forward);
      hit = ray.intersectObject(plain, true)[0];
      if (hit || index % 7 === 0) break;
    }
    if (hit) landing.copy(hit.point).addScaledVector(forward, -.012);
    return {
      origin: landing.clone().add(new THREE.Vector3((random() - .5) * 1.23, 1.18 + random() * 1.56, .30 + random() * .38)),
      destination: landing,
      diameter: .016 + Math.pow(random(), 2.4) * .049,
      delay: Math.pow(random(), 1.45) * .70,
    };
  });
  oil.mesh.renderOrder = 4;
  spice.mesh.renderOrder = 5;
  const surface = oilSurface();
  group.add(surface.mesh, oil.mesh, spice.mesh);
  light(group, '#ffe5be', 1.96, [-3.9, 6, 3.5]);
  light(group, '#ffba55', 2.7, [2, 2, -4]);
  light(group, '#ef691f', .79, [3.5, -2, 2]);
  group.add(new THREE.HemisphereLight('#ffcf93', '#77300a', .59));
  // Ensachage: a cold nitrogen-blue light wraps the finished chip.
  const nitrogen = light(group, '#5fc4ff', 0, [-2.6, 1.4, -2.4]);
  const nitrogenFill = light(group, '#9ad8ff', 0, [3, 3.5, 3]);

  function update(time: number, immersion: number, lift: number, coat: number, pack = 0): void {
    hero.position.set(.20 - .17 * (1 - lift) - .1 * pack, -.48 + .56 * lift + .22 * pack + .035 * Math.sin(time * 1.1), .08);
    hero.rotation.set(
      .45 + lift * .64 - .32 * pack + .027 * Math.sin(time * .82),
      -.15 - .3 * (1 - lift) + .5 * pack,
      .15 + .24 * (1 - lift) + .022 * Math.cos(time * .96),
    );
    nitrogen.intensity = 5.5 * pack;
    nitrogenFill.intensity = .9 * pack;
    surface.mesh.visible = immersion > .003;
    surface.time.value = time;
    surface.strength.value = immersion;
    oil.mesh.visible = immersion > .003;
    oil.uniforms.uOpacity.value = immersion * .93;
    seasoning.value = THREE.MathUtils.smoothstep(coat, .27, .94);
    spice.uniforms.uOpacity.value = .98;
    spice.uniforms.uProgress.value = coat;
    spice.mesh.visible = coat > 0 && coat < 1;
  }

  return { group, oil, spice, update };
}
