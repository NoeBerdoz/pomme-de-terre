import * as THREE from 'three';
import type { AssetLibrary } from '../../core/assets';
import { light, model, placeOn, softDisc, standardMaterials } from './stage';

const cities = [
  { name: 'Zurich', anchor: 'zurich', offset: [.100, .044] },
  { name: 'Bâle', anchor: 'basel', offset: [-.065, -.032] },
  { name: 'Berne', anchor: 'bern', offset: [-.078, .004] },
  { name: 'Genève', anchor: 'geneve', offset: [-.063, .035] },
  { name: 'Lugano', anchor: 'lugano', offset: [.095, .026] },
] as const;

/** Where, along the route to the last city, the van stops at the end of the tour. */
const LAST_STOP = .78;

const terrainPalette: Record<string, string> = {
  Plateau: '#877965',
  Foothills: '#a28b70',
  'Alpine stone': '#bcaa92',
  'High summits': '#ddcdb1',
  Lakes: '#154f59',
  'Enamel water': '#156274',
  'Satin relief': '#ab947c',
  'Cut limestone': '#615147',
};

function terrainFinish(terrain: THREE.Object3D): void {
  for (const material of standardMaterials(terrain)) {
    const color = terrainPalette[material.name];
    if (color) material.color.set(color);
    if (material.name !== 'Satin relief') continue;
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = 'varying float vHeight;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvHeight = position.y;',
      );
      shader.fragmentShader = 'varying float vHeight;\n' + shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float cell = vHeight / .0042;
        float width = fwidth(cell);
        float isoline = 1. - smoothstep(.035, .035 + width * .74, abs(fract(cell - .5) - .5));
        diffuseColor.rgb *= 1. - isoline * .22 * (1. - smoothstep(.35, 1.1, width));`,
      );
    };
  }
}

function cityLabel(name: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.font = '600 36px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const width = ctx.measureText(name).width + 32;
  ctx.fillStyle = 'rgba(19, 11, 12, 0.92)';
  ctx.beginPath();
  ctx.roundRect(128 - width / 2, 7, width, 50, 8);
  ctx.fill();
  ctx.fillStyle = '#fff0df';
  ctx.fillText(name, 128, 33);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, depthWrite: false }));
  sprite.renderOrder = 12;
  sprite.scale.set(.188, .047, 1);
  return sprite;
}

function markerRing(radius: number, width: number, color: string): THREE.Mesh {
  const material = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(radius, radius + width, 80), material);
  ring.rotation.x = -Math.PI / 2;
  return ring;
}

const routeSegments = 56;
const routeSides = 5;

export function deliverySet(assets: AssetLibrary) {
  const group = new THREE.Group();
  const map = new THREE.Group();
  const relief = model(assets, 'swiss_relief');
  terrainFinish(relief);
  map.add(relief);
  relief.updateMatrixWorld(true);

  const shadow = softDisc('#020103', .8, 8, 5.0);
  shadow.position.set(0, -.51, .05);
  group.add(shadow, map);
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const origin = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const height = (x: number, z: number, fallback: number): number => {
    ray.set(origin.set(x, .24, z), down);
    return ray.intersectObject(relief, true)[0]?.point.y ?? fallback;
  };
  const anchor = (name: string) => relief.getObjectByName(name)?.getWorldPosition(new THREE.Vector3());
  const hub = anchor('spreitenbach') ?? new THREE.Vector3(.04, -.035, -.24);

  const pin = new THREE.Mesh(
    new THREE.SphereGeometry(.010, 20, 12),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, .055, .028) }),
  );
  pin.position.copy(hub).addScaledVector(up, .017);
  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(.002, .0033, .017, 8),
    new THREE.MeshBasicMaterial({ color: '#d91e18' }),
  );
  pedestal.position.copy(hub).addScaledVector(up, .0085);
  const ring = markerRing(.161, .0027, '#ff5646');
  ring.position.copy(hub).addScaledVector(up, .022);
  const pulse = markerRing(.159, .0044, '#ff6b52');
  pulse.position.copy(ring.position).addScaledVector(up, .001);
  const inner = markerRing(.025, .002, '#ffad7b');
  inner.position.copy(hub).addScaledVector(up, .007);
  map.add(pin, pedestal, ring, pulse, inner);

  const locatorGeometry = new THREE.BufferGeometry();
  const locatorPositions = new THREE.BufferAttribute(new Float32Array(9), 3);
  locatorGeometry.setAttribute('position', locatorPositions);
  const locatorOpacity = { value: 0 };
  const locator = new THREE.Line(locatorGeometry, new THREE.ShaderMaterial({
    uniforms: { uOpacity: locatorOpacity },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    vertexShader: /* glsl */ `void main() { gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      void main() { gl_FragColor = vec4(.83, .22, .081, uOpacity); }
    `,
  }));
  locator.renderOrder = 11;
  locator.frustumCulled = false;
  group.add(locator);

  const routeMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.86, .56, .16) });
  const liveMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, .84, .33) });
  const routeTip = new THREE.Mesh(new THREE.SphereGeometry(.0055, 10, 6), liveMaterial);
  map.add(routeTip);
  const routes = cities.flatMap(({ name, anchor: key, offset }, index) => {
    const target = anchor(key);
    if (!target) return [];

    const cityMarker = new THREE.Mesh(new THREE.SphereGeometry(.0058, 12, 8), liveMaterial);
    cityMarker.position.copy(target).addScaledVector(up, .009);
    const label = cityLabel(name);
    label.position.copy(target).add(new THREE.Vector3(offset[0], .038, offset[1]));
    map.add(cityMarker, label);

    const points = [];
    const lateral = new THREE.Vector3(target.z - hub.z, 0, hub.x - target.x);
    for (let i = 0; i <= 28; i++) {
      const fraction = i / 28;
      const bend = Math.sin(fraction * Math.PI) * (.14 + .08 * (index % 2));
      const point = hub.clone().lerp(target, fraction).addScaledVector(lateral, bend);
      point.y = height(point.x, point.z, point.y) + .006;
      points.push(point);
    }
    const curve = new THREE.CatmullRomCurve3(points);
    const geometry = new THREE.TubeGeometry(curve, routeSegments, .0024, routeSides, false);
    const line = new THREE.Mesh(geometry, routeMaterial);
    map.add(line);
    return [{ geometry, curve, cityMarker, label }];
  });

  const van = model(assets, 'service_frais_van');
  placeOn(van, 0, 0, 0);
  const car = new THREE.Group();
  car.add(van);
  map.add(car);
  standardMaterials(van);
  const tireShadow = softDisc('#160a06', .76, .145, .082);
  tireShadow.position.y = .0015;
  car.add(tireShadow);
  map.scale.setScalar(4.92);
  light(group, '#fff3df', 1.93, [-3.6, 7.8, 4.1]);
  light(group, '#ffd2aa', 1.42, [4, 4, -5]);
  group.add(new THREE.HemisphereLight('#ffefe1', '#392021', .65));

  const markerMaterial = pulse.material as THREE.MeshBasicMaterial;
  const ringMaterial = ring.material as THREE.MeshBasicMaterial;
  const point = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const screenPin = new THREE.Vector3();
  const legs: { route: number; outbound: boolean; start: number; length: number }[] = [];
  let tourLength = 0;
  routes.forEach(({ curve }, index) => {
    const length = curve.getLength() + .18;
    legs.push({ route: index, outbound: true, start: tourLength, length });
    tourLength += length;
    if (index === routes.length - 1) return;
    legs.push({ route: index, outbound: false, start: tourLength, length });
    tourLength += length;
  });

  function update(
    camera: THREE.PerspectiveCamera, time: number, appearance: number, coverage: number, reach: number, travel: number,
  ): void {
    map.position.y = THREE.MathUtils.lerp(-.36, .055, appearance);
    pin.scale.setScalar(Math.max(.001, coverage) * (1 + Math.sin(time * 4.2) * .16));
    pedestal.visible = coverage > .06;
    inner.visible = coverage > .36;
    const phase = (time * .46) % 1;
    ring.scale.setScalar(Math.max(.001, coverage));
    const reachOpacity = coverage * reach;
    ring.visible = pulse.visible = reachOpacity > .003;
    ringMaterial.opacity = reachOpacity * .72;
    pulse.scale.setScalar(Math.max(.001, coverage) * (.25 + phase * .86));
    markerMaterial.opacity = reachOpacity * .68 * Math.sin(Math.PI * phase);

    locatorOpacity.value = THREE.MathUtils.smoothstep(coverage, .60, .98) * .86;
    if (locatorOpacity.value > .003) {
      camera.updateMatrixWorld();
      map.localToWorld(screenPin.copy(pin.position)).project(camera);
      const startX = 2 * (.062 + .323 / camera.aspect) - 1;
      locatorPositions.setXYZ(0, startX, .734, 0);
      locatorPositions.setXYZ(1, screenPin.x - .052, .734, 0);
      locatorPositions.setXYZ(2, screenPin.x - .014, screenPin.y + .006, 0);
      locatorPositions.needsUpdate = true;
    }

    const journey = travel * tourLength;
    const leg = legs.find(({ start, length }) => journey < start + length) ?? legs.at(-1);
    const fraction = leg ? THREE.MathUtils.clamp((journey - leg.start) / leg.length, 0, 1) : 0;
    const outbound = leg?.outbound ?? true;
    const routeIndex = leg?.route ?? 0;
    routes.forEach((route, index) => {
      const reached = index < routeIndex || (index === routeIndex && (!outbound || fraction > .95));
      const drawn = reached ? 1 : index === routeIndex ? fraction : 0;
      route.geometry.setDrawRange(0, Math.ceil(drawn * routeSegments) * routeSides * 6);
      route.cityMarker.visible = coverage > .32;
      route.label.visible = coverage > .55;
      route.label.material.opacity = (reached ? 1 : .79) * coverage;
    });

    const currentRoute = routes[routeIndex];
    car.visible = travel > .005 && Boolean(currentRoute);
    routeTip.visible = car.visible;
    if (currentRoute && car.visible) {
      // On the last leg the van parks short of its city, so its dot and label stay in view.
      const last = outbound && routeIndex === routes.length - 1;
      const p = outbound ? (last ? Math.min(fraction, LAST_STOP) : fraction) : 1 - fraction;
      currentRoute.curve.getPointAt(p, point);
      currentRoute.curve.getTangentAt(p, tangent);
      car.position.copy(point).addScaledVector(up, .0015);
      car.rotation.y = Math.atan2(-tangent.z, tangent.x) + (outbound ? 0 : Math.PI);
      // The glowing tip stays at the head of the line being drawn, past the parked van.
      if (outbound) currentRoute.curve.getPointAt(fraction, point);
      routeTip.position.copy(point).addScaledVector(up, .002);
      routeTip.scale.setScalar(travel > .995 ? 0 : 1);
    }
  }

  return { group, update };
}
