import * as THREE from 'three';
import type { AssetLibrary } from '../../core/assets';
import { bag } from '../../shared/props';
import { light, softDisc, standardMaterials } from './stage';

export function revealSet(assets: AssetLibrary) {
  const group = new THREE.Group();
  const hero = new THREE.Group();
  const pack = bag(assets);
  pack.scale.setScalar(9.1);
  hero.add(pack);
  group.add(hero);

  for (const material of standardMaterials(pack)) {
    const film = new THREE.MeshPhysicalMaterial({
      name: material.name,
      map: material.map,
      color: material.color,
      side: material.side,
      roughness: material.name.includes('reverse') ? .34 : .25,
      metalness: .14,
      clearcoat: .51,
      clearcoatRoughness: .23,
      envMapIntensity: 1,
    });
    pack.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      if (Array.isArray(object.material)) {
        object.material = object.material.map((original) => original === material ? film : original);
      } else if (object.material === material) {
        object.material = film;
      }
    });
  }

  const key = light(group, '#fff0db', 0, [-4.2, 5, 4.4]);
  const fill = light(group, '#ffe1b7', 0, [4, 1.8, 5]);
  const rim = light(group, '#ffad48', 0, [2.5, 3.2, -2.5]);
  const redRim = light(group, '#ff4320', 0, [-3.9, 1, -2.9]);
  // « … mais il a un problème »: one cold light from above.
  const cold = light(group, '#bcd6ff', 0, [.3, 6.5, 1.4]);
  const glow = softDisc('#e87225', .36, 4.4, 1.50);
  glow.position.set(0, -1.39, .08);
  group.add(glow);

  function update(time: number, turn: number, exposure: number, trouble = 0): void {
    hero.position.set(.17 * (1 - turn), .25 - (1 - turn) * .39 + Math.sin(time * 1.04) * .039, 0);
    hero.rotation.set(
      -.16 + turn * .13 + Math.sin(time * .89) * .013,
      -1.55 + turn * 1.57 + Math.sin(time * .68) * .085,
      .13 * (1 - turn) + Math.cos(time * .87) * .025,
    );
    const spread = THREE.MathUtils.smoothstep(exposure, .18, .91);
    const warm = 1 - .85 * trouble;
    key.intensity = 1.85 * spread * warm;
    fill.intensity = .66 * spread * warm;
    rim.intensity = 3.8 * exposure * warm;
    redRim.intensity = 1.6 * exposure * (1 - trouble);
    cold.intensity = 0.9 * trouble;
    key.position.x = -4.7 + turn * 2.7 + .45 * Math.sin(time * .76);
    glow.scale.setScalar(.43 + exposure * .57);
    (glow.material as THREE.ShaderMaterial).uniforms.uOpacity.value = exposure * .47 * (1 - .8 * trouble);
  }

  return { group, update };
}
