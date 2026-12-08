import * as THREE from 'three';
import type { AssetLibrary } from '../../core/assets';
import { chip } from '../../shared/props';

export function materialsOf(object: THREE.Object3D): THREE.Material[] {
  const materials = new Set<THREE.Material>();
  object.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    part.castShadow = false;
    part.receiveShadow = false;
    const surface = Array.isArray(part.material) ? part.material : [part.material];
    for (const material of surface) materials.add(material);
  });
  return [...materials];
}

export function gildedChip(assets: AssetLibrary, shards = false): THREE.Object3D {
  const object = chip(assets, shards ? 'chip_shards' : 'chip_paprika');
  for (const m of materialsOf(object)) {
    if (!(m instanceof THREE.MeshStandardMaterial)) continue;
    // The baked chip colour doubles as a warm light-through tint without a transmission pass.
    if (m instanceof THREE.MeshPhysicalMaterial) m.transmission = 0;
    m.roughness = 0.65;
    m.emissiveMap = m.map;
    m.emissive.set('#f4ad55');
    m.emissiveIntensity = 0.42;
  }
  return object;
}

export function posed(model: THREE.Object3D, scale: number, rx: number, ry: number, rz: number): THREE.Group {
  const pose = new THREE.Group();
  pose.add(model);
  pose.scale.setScalar(scale);
  pose.rotation.set(rx, ry, rz);
  return pose;
}

export function contactY(object: THREE.Object3D, floor: number): number {
  return floor - new THREE.Box3().setFromObject(object, true).min.y;
}
