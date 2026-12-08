import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';

/**
 * Every model the show may use, by file name in public/models/ (without .glb).
 * A missing file is not an error: `get()` returns null and the world shows its procedural stand-in.
 * Named parts are listed in orchestration/briefs/astra-assets.md.
 */
export const MODEL_NAMES = [
  'potato_raw',
  'zweifel_bag',
  'zweifel_bag_open',
  'chip_set',
  'potato_plant',
  'soil_block',
  'gentil_dragon',
  'origins_props',
  'dishes',
  'swiss_relief',
  'service_frais_van',
  'wahlen_field',
  'swiss_flag_pick',
  'life_bag',
  'living_room',
] as const;
export type ModelName = (typeof MODEL_NAMES)[number];

/** Images (logo, textures) in public/textures/, loaded as sRGB textures. Missing → null. */
export const TEXTURE_NAMES = ['zweifel_logo'] as const;
export type TextureName = (typeof TEXTURE_NAMES)[number];

export class AssetLibrary {
  private gltfs = new Map<ModelName, GLTF>();
  private textures = new Map<TextureName, THREE.Texture>();
  private loader: GLTFLoader;

  constructor(renderer: THREE.WebGLRenderer) {
    const base = import.meta.env.BASE_URL;
    const draco = new DRACOLoader().setDecoderPath(`${base}decoders/draco/`);
    const ktx2 = new KTX2Loader().setTranscoderPath(`${base}decoders/basis/`).detectSupport(renderer);
    this.loader = new GLTFLoader()
      .setDRACOLoader(draco)
      .setKTX2Loader(ktx2)
      .setMeshoptDecoder(MeshoptDecoder);
  }

  async loadAll(onProgress: (done: number, total: number) => void): Promise<void> {
    const base = import.meta.env.BASE_URL;
    const total = MODEL_NAMES.length + TEXTURE_NAMES.length;
    let done = 0;
    const tick = () => onProgress(++done, total);
    const models = MODEL_NAMES.map(async (name) => {
      try {
        const head = await fetch(`${base}models/${name}.glb`, { method: 'HEAD' });
        const type = head.headers.get('content-type') ?? '';
        if (head.ok && !type.includes('text/html')) {
          this.gltfs.set(name, await this.loader.loadAsync(`${base}models/${name}.glb`));
        } else {
          console.info(`[assets] ${name}.glb not found, using stand-in`);
        }
      } catch (e) {
        console.warn(`[assets] ${name}.glb failed to load`, e);
      }
      tick();
    });
    const tex = TEXTURE_NAMES.map(async (name) => {
      for (const ext of ['png', 'webp', 'jpg']) {
        try {
          const url = `${base}textures/${name}.${ext}`;
          const head = await fetch(url, { method: 'HEAD' });
          const type = head.headers.get('content-type') ?? '';
          if (!head.ok || type.includes('text/html')) continue;
          const t = await new THREE.TextureLoader().loadAsync(url);
          t.colorSpace = THREE.SRGBColorSpace;
          t.anisotropy = 8;
          this.textures.set(name, t);
          break;
        } catch {
          /* try next extension */
        }
      }
      tick();
    });
    await Promise.all([...models, ...tex]);
  }

  /** The loaded glTF, or null when the file is not there yet. Do not add its scene twice: use `clone`. */
  get(name: ModelName): GLTF | null {
    return this.gltfs.get(name) ?? null;
  }

  /** A fresh copy of the model's scene (materials shared), or null. */
  clone(name: ModelName): THREE.Object3D | null {
    const g = this.gltfs.get(name);
    return g ? skeletonClone(g.scene) : null;
  }

  /** A fresh copy of one named part of a model (with its children), or null. */
  part(name: ModelName, partName: string): THREE.Object3D | null {
    const g = this.gltfs.get(name);
    const p = g?.scene.getObjectByName(partName);
    return p ? skeletonClone(p) : null;
  }

  texture(name: TextureName): THREE.Texture | null {
    return this.textures.get(name) ?? null;
  }
}
