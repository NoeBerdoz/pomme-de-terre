import * as THREE from 'three';
import { BloomEffect, SMAAEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect, type Effect } from 'postprocessing';
import { World } from '../core/world';
import type { WorldContext } from '../core/types';

/**
 * Placeholder world: a coloured object on a floor, the camera moving a little per beat.
 * Each real world replaces its stand-in entirely.
 */
export function standIn(
  world: World,
  ctx: WorldContext,
  opts: { background: string; color: string; beats: string[]; shape?: 'potato' | 'bag' | 'box' },
): THREE.Mesh {
  const s = world.scene;
  s.background = new THREE.Color(opts.background);
  s.environment = ctx.env.room;
  s.environmentIntensity = 0.6;
  const key = new THREE.DirectionalLight('#fff4e0', 3);
  key.position.set(3, 4, 2);
  s.add(key, new THREE.AmbientLight('#ffffff', 0.2));
  const geo =
    opts.shape === 'bag'
      ? new THREE.BoxGeometry(0.22, 0.32, 0.08, 8, 8, 8)
      : opts.shape === 'box'
        ? new THREE.BoxGeometry(0.2, 0.2, 0.2)
        : new THREE.SphereGeometry(0.1, 64, 32).scale(1.3, 0.85, 0.95);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: opts.color, roughness: 0.55 }));
  s.add(mesh);
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(3, 64).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: opts.background, roughness: 1 }),
  );
  floor.position.y = -0.25;
  s.add(floor);
  world.camera.position.set(0, 0.1, 1);
  world.camera.lookAt(0, 0, 0);
  const tl = world.tl;
  opts.beats.forEach((id, i) => {
    const t0 = tl.duration();
    tl.to(mesh.rotation, { y: (i + 1) * 1.2, duration: 1.2, ease: 'power2.inOut' }, t0);
    tl.to(world.camera.position, { x: Math.sin(i) * 0.3, z: 1 - i * 0.08, duration: 1.2, ease: 'power2.inOut' }, t0);
    tl.addLabel(id, t0 + 1.2);
  });
  return mesh;
}

export function standInEffects(): Effect[] {
  return [
    new SMAAEffect(),
    new BloomEffect({ intensity: 0.6, luminanceThreshold: 0.8, mipmapBlur: true }),
    new VignetteEffect({ darkness: 0.5 }),
    new ToneMappingEffect({ mode: ToneMappingMode.AGX }),
  ];
}
