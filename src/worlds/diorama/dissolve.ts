import * as THREE from 'three';

/**
 * Lets every standard material under `root` burn away into gold sparks: fragments whose noise
 * value falls under the `amount` threshold are discarded, with a hot edge just above it. The
 * threshold grows from the centre outwards, so the cut empties from its heart.
 * Wraps any onBeforeCompile already set (the growing plant has one) and keeps programs apart.
 */
export function dissolvable(root: THREE.Object3D, amount: { value: number }, centre: THREE.Vector3): void {
  const done = new Set<THREE.Material>();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (done.has(material) || !(material instanceof THREE.MeshStandardMaterial)) continue;
      done.add(material);
      const previous = material.onBeforeCompile.bind(material);
      const previousKey = material.customProgramCacheKey.bind(material);
      material.onBeforeCompile = (shader, renderer) => {
        previous(shader, renderer);
        shader.uniforms.dissolve = amount;
        shader.uniforms.dissolveCentre = { value: centre };
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vDissolvePos;')
          .replace('#include <project_vertex>', `
            #include <project_vertex>
            vDissolvePos = (modelMatrix * vec4(transformed, 1.0)).xyz;
          `);
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', `
            #include <common>
            uniform float dissolve;
            uniform vec3 dissolveCentre;
            varying vec3 vDissolvePos;
            float dHash(vec3 p) {
              p = fract(p * 0.3183099 + 0.1);
              p *= 17.0;
              return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
            }
            float dNoise(vec3 x) {
              vec3 i = floor(x);
              vec3 f = fract(x);
              f = f * f * (3.0 - 2.0 * f);
              return mix(mix(mix(dHash(i), dHash(i + vec3(1, 0, 0)), f.x), mix(dHash(i + vec3(0, 1, 0)), dHash(i + vec3(1, 1, 0)), f.x), f.y),
                mix(mix(dHash(i + vec3(0, 0, 1)), dHash(i + vec3(1, 0, 1)), f.x), mix(dHash(i + vec3(0, 1, 1)), dHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
            }
            float dissolveField() {
              float n = dNoise(vDissolvePos * 22.0) * 0.6 + dNoise(vDissolvePos * 61.0) * 0.4;
              return n * 0.55 + length(vDissolvePos - dissolveCentre) * 0.9;
            }
          `)
          .replace('#include <clipping_planes_fragment>', `
            #include <clipping_planes_fragment>
            float dissolveValue = dissolveField();
            float dissolveEdge = dissolve * 1.7 - 0.05;
            if (dissolve > 0.0 && dissolveValue < dissolveEdge) discard;
          `)
          .replace('#include <emissivemap_fragment>', `
            #include <emissivemap_fragment>
            if (dissolve > 0.0) {
              float hot = 1.0 - smoothstep(dissolveEdge, dissolveEdge + 0.045, dissolveValue);
              totalEmissiveRadiance += vec3(1.0, 0.6, 0.2) * hot * 4.0;
            }
          `);
      };
      material.customProgramCacheKey = () => `dissolve|${previousKey()}|${material.uuid}`;
      material.needsUpdate = true;
    }
  });
}
