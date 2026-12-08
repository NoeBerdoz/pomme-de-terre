import * as THREE from 'three';
import type { AssetLibrary, ModelName } from '../core/assets';

/**
 * Shared hero props, cloned per world WITH their own materials, so one world can turn the bag
 * translucent or tint the chip without touching the others.
 *
 * Asset facts (from public/models, see orchestration/reports/astra-assets.md):
 * - potato_raw: mesh `potato_skin`, empties `eye_01`…`eye_04`; ~9 cm long, metres.
 * - zweifel_bag / zweifel_bag_open: mesh `bag_shell` (front artwork + reverse; open variant adds a foil lining); ~22 × 32 cm.
 * - chip_set: `chip_plain`, `chip_paprika`, `chip_shards` (children `shard_01…28`), `chip_var_01…05`; ~5 cm, 1 mm thick.
 */

export function deepClone<T extends THREE.Object3D>(src: T): T {
  const copy = src.clone(true) as T;
  copy.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.material = Array.isArray(m.material) ? m.material.map((x) => x.clone()) : m.material.clone();
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
  return copy;
}

function fromAsset(assets: AssetLibrary, name: ModelName, part?: string): THREE.Object3D | null {
  const g = assets.get(name);
  if (!g) return null;
  const src = part ? g.scene.getObjectByName(part) : g.scene;
  if (!src) return null;
  const copy = deepClone(src);
  if (part) copy.position.set(0, 0, 0); // a part is re-centred on its own pivot
  return copy;
}

function fallback(geo: THREE.BufferGeometry, color: string): THREE.Mesh {
  return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.6 }));
}

/** The hero potato (~9 cm). */
export function potato(assets: AssetLibrary): THREE.Object3D {
  return (
    fromAsset(assets, 'potato_raw') ??
    fallback(new THREE.SphereGeometry(0.045, 48, 32).scale(1, 0.62, 0.7), '#b98d55')
  );
}

/** The Zweifel Paprika bag (closed, inflated) or the opened one. */
export function bag(assets: AssetLibrary, open = false): THREE.Object3D {
  return (
    fromAsset(assets, open ? 'zweifel_bag_open' : 'zweifel_bag') ??
    fallback(new THREE.BoxGeometry(0.22, 0.32, 0.08), '#f0a020')
  );
}

export type ChipKind = 'chip_plain' | 'chip_paprika' | 'chip_shards' | `chip_var_0${1 | 2 | 3 | 4 | 5}`;

/** One chip (or the shard group, whose children `shard_*` fit back into the whole chip). */
export function chip(assets: AssetLibrary, kind: ChipKind = 'chip_paprika'): THREE.Object3D {
  return (
    fromAsset(assets, 'chip_set', kind) ??
    fallback(new THREE.CylinderGeometry(0.025, 0.025, 0.001, 32), '#e7b04c')
  );
}

/** World-space size of an object's bounding box. */
export function sizeOf(o: THREE.Object3D): THREE.Vector3 {
  return new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
}

/** Shift an object's children so its bounding-box centre sits at its origin. */
export function centre(o: THREE.Object3D): THREE.Object3D {
  const box = new THREE.Box3().setFromObject(o);
  const c = box.getCenter(new THREE.Vector3());
  o.children.forEach((ch) => ch.position.sub(c));
  return o;
}
