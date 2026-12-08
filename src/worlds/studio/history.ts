import * as THREE from 'three';
import type { AssetLibrary } from '../../core/assets';
import { particles } from './particles';
import { galleryFloor, light, model, noTransmission, placeOn, softDisc, standardMaterials } from './stage';

export const plinthSpacing = 8.22;

function plinth(radius: number, top: number): THREE.Group {
  const group = new THREE.Group();
  const foot = -1.04;
  const material = new THREE.MeshPhysicalMaterial({
    color: '#381218',
    metalness: .23,
    roughness: .39,
    envMapIntensity: .45,
    clearcoat: .33,
    clearcoatRoughness: .31,
  });
  const profile = [
    [0, foot], [radius - .05, foot], [radius, foot + .045],
    [radius, top - .10], [radius - .017, top - .046], [radius - .065, top], [0, top],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  group.add(new THREE.Mesh(new THREE.LatheGeometry(profile, 80), material));

  const brass = new THREE.MeshStandardMaterial({
    color: '#c18a54',
    metalness: .79,
    roughness: .28,
    emissive: '#412009',
    emissiveIntensity: .33,
  });
  const inlay = new THREE.Mesh(new THREE.TorusGeometry(radius - .008, .009, 5, 96), brass);
  inlay.rotation.x = -Math.PI / 2;
  inlay.position.y = top - .082;
  group.add(inlay);
  return group;
}

export function historySet(assets: AssetLibrary) {
  const group = new THREE.Group();
  group.add(galleryFloor(plinthSpacing));
  light(group, '#ffead5', 1.68, [-4, 7, 5]);
  light(group, '#ffbb85', 2.48, [3.7, 3, -4]);
  light(group, '#db9987', .43, [5, 1.5, 4]);
  group.add(new THREE.HemisphereLight('#ffecd8', '#76352c', .47));

  const bottleStand = plinth(1.01, .08);
  const bottle = model(assets, 'origins_props', 'juice_bottle');
  bottle.scale.setScalar(9.45);
  bottle.rotation.y = -.09;
  placeOn(bottle, 0, .08, 0);
  noTransmission(bottle);
  const glass = standardMaterials(bottle).find((material) => material.name === 'Amber bottle glass');
  if (glass) {
    glass.color.set('#42572c');
    glass.envMapIntensity = 1.45;
    glass.roughness = .125;
    glass.onBeforeCompile = (shader) => {
      shader.vertexShader = 'varying float vBodyHeight;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nvBodyHeight = position.y;',
      );
      shader.fragmentShader = 'varying float vBodyHeight;\n' + shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float thickness = smoothstep(-.10, .14, vBodyHeight);
        float facing = 1. - max(0., dot(normalize(vViewPosition), normal));
        totalEmissiveRadiance += vec3(.043, .044, .008) * (thickness * .3 + facing * .7);`,
      );
    };
  }
  const bottleContact = softDisc('#070401', .69, 1.18, 1.2);
  bottleContact.position.set(0, .082, 0);
  group.add(bottleStand, bottleContact, bottle);

  const panStand = plinth(1.52, .17);
  panStand.position.x = plinthSpacing;
  const pan = model(assets, 'origins_props', 'farm_pan');
  pan.scale.setScalar(6.85);
  pan.rotation.set(.24, -.15, .04);
  placeOn(pan, plinthSpacing, .19, .04);
  const oilTime = { value: 0 };
  const oilHeat = { value: 0 };
  const oil = standardMaterials(pan).find((material) => material.name === 'Hot rapeseed oil');
  if (oil) {
    oil.onBeforeCompile = (shader) => {
      shader.uniforms.uOilTime = oilTime;
      shader.uniforms.uOilHeat = oilHeat;
      shader.vertexShader = 'varying vec2 vOil;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nvOil = position.xz;',
      );
      shader.fragmentShader = 'varying vec2 vOil;\nuniform float uOilTime;\nuniform float uOilHeat;\n' +
        shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          float rings = 0.;
          for (int i = 0; i < 4; i++) {
            float a = float(i) * 2.42;
            vec2 center = vec2(cos(a), sin(a)) * .087;
            float phase = fract(uOilTime * .71 + float(i) * .32);
            float radius = length(vOil - center);
            float edge = exp(-850. * abs(radius - phase * .08));
            rings += edge * sin(phase * 3.14159);
          }
          totalEmissiveRadiance += vec3(.28, .13, .018) * rings * uOilHeat;`,
        );
    };
  }
  const sizzle = particles(118, 83, 'rising', 'spark', (random) => {
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(random()) * .86;
    const origin = new THREE.Vector3(plinthSpacing - .35 + Math.cos(a) * r, .67 + random() * .13, Math.sin(a) * r * .78);
    return {
      origin,
      destination: origin.clone().add(new THREE.Vector3((random() - .5) * .42, .30 + random() * .82, .18)),
      diameter: .012 + Math.pow(random(), 4) * .044,
      delay: random(),
    };
  });
  const panContact = softDisc('#120805', .67, 2.25, 1.91);
  panContact.position.set(plinthSpacing - .32, .172, .02);
  group.add(panStand, panContact, pan, sizzle.mesh);

  const dragonStand = plinth(1.75, -.06);
  dragonStand.position.x = plinthSpacing * 2;
  const dragon = model(assets, 'gentil_dragon');
  dragon.scale.setScalar(1.8);
  dragon.rotation.y = -.12;
  placeOn(dragon, plinthSpacing * 2, -.06, 0);
  const firebox = standardMaterials(dragon).filter((material) => material.emissive.getHex() !== 0);
  // 1958, the birth of Zweifel chips: a warm golden light blooms over the pan.
  const birth = new THREE.PointLight('#ffc46b', 0, 4.2, 2);
  birth.position.set(plinthSpacing - .2, 2.1, 1.3);
  group.add(birth);
  const heat = new THREE.PointLight('#ff4e19', 0, 3.1, 2);
  heat.position.set(plinthSpacing * 2 - .57, .89, .94);
  group.add(dragonStand, dragon, heat);

  return { group, firebox, heat, birth, sizzle, oilTime, oilHeat };
}
