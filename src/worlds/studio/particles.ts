import * as THREE from 'three';

export function randomSequence(seed: number): () => number {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

type Particle = {
  origin: THREE.Vector3;
  destination: THREE.Vector3;
  diameter: number;
  delay: number;
};

type Motion = 'spray' | 'rising' | 'seasoning';
type Surface = 'water' | 'oil' | 'spark' | 'spice';

const motions: Record<Motion, string> = {
  spray: /* glsl */ `
    float p = clamp((uProgress - aDelay) / (1. - aDelay), 0., 1.);
    float move = 1. - pow(1. - p, 2.5);
    vec3 transformed = mix(position, aDestination, move);
    transformed.y += .65 * sin(move * 3.14159) + .05 * sin(uTime * 1.1 + aRandom * 18.) * move;
    float strength = smoothstep(0., .095, p);
  `,
  rising: /* glsl */ `
    float p = fract(aDelay + uTime * (.075 + aRandom * .22));
    vec3 transformed = mix(position, aDestination, p);
    transformed.x += .14 * sin(p * 5. + aRandom * 20.) * p;
    transformed.z += .08 * cos(p * 6. + aRandom * 11.) * p;
    float strength = smoothstep(0., .15, p) * (1. - smoothstep(.52, 1., p));
  `,
  seasoning: /* glsl */ `
    float p = clamp((uProgress - aDelay) / (1. - aDelay), 0., 1.);
    float fall = p * p;
    vec3 transformed = mix(position, aDestination, fall);
    transformed.x += sin(7. * p + aRandom * 20.) * .20 * sin(p * 3.14159);
    transformed.y += sin(clamp((p - .86) * 22., 0., 3.14159)) * .07;
    float strength = smoothstep(0., .12, p) * (1. - smoothstep(.93, 1., p));
  `,
};

const surfaces: Record<Surface, string> = {
  water: /* glsl */ `
    float highlight = exp(-43. * dot(p + vec2(.39, .41), p + vec2(.39, .41)));
    float glimmer = exp(-39. * dot(p - vec2(.50, .43), p - vec2(.50, .43)));
    float edge = smoothstep(.58, .95, r);
    float lens = exp(-10. * dot(p - vec2(.22, .29), p - vec2(.22, .29)));
    color = vec3(.045, .15, .21) + vec3(.36, .94, 1.24) * (edge * .80 + lens * .38);
    color += vec3(1.8, 2.2, 2.6) * highlight + vec3(.6, 1.0, 1.24) * glimmer;
    alpha *= .33 + edge * .37 + highlight * .30;
  `,
  oil: /* glsl */ `
    float gleam = exp(-36. * dot(p + vec2(.33, .4), p + vec2(.33, .4)));
    float edge = smoothstep(.52, .96, r);
    float gold = smoothstep(-.46, .86, p.y);
    color = mix(vec3(.55, .11, .008), vec3(1.6, .69, .13), gold);
    color += vec3(2.5, 1.4, .50) * gleam;
    alpha *= .10 + edge * .54 + gleam * .34;
  `,
  spark: /* glsl */ `
    color = mix(vec3(.98, .07, .008), vec3(2.3, 1.04, .24), vRandom);
    alpha *= exp(-2.5 * r * r);
  `,
  spice: /* glsl */ `
    float phase = vRandom * 38. + uTime * (1. + vRandom);
    vec2 q = mat2(cos(phase), -sin(phase), sin(phase), cos(phase)) * p;
    float salt = step(.82, vRandom);
    float grain = max(abs(q.y), abs(q.x) * 1.23);
    alpha = vOpacity * (1. - smoothstep(.56, .84, grain));
    vec3 paprika = mix(vec3(.56, .032, .007), vec3(1.5, .26, .042), vRandom);
    vec3 crystal = mix(vec3(.55, .60, .62), vec3(1.9, 1.6, 1.23), step(q.x, q.y));
    color = mix(paprika, crystal, salt);
    alpha *= step(r, 1.);
  `,
};

export function particles(
  count: number,
  seed: number,
  motion: Motion,
  surface: Surface,
  sample: (random: () => number, index: number) => Particle,
) {
  const random = randomSequence(seed);
  const origins: number[] = [];
  const destinations: number[] = [];
  const diameters: number[] = [];
  const delays: number[] = [];
  const randomness: number[] = [];
  for (let i = 0; i < count; i++) {
    const particle = sample(random, i);
    origins.push(...particle.origin.toArray());
    destinations.push(...particle.destination.toArray());
    diameters.push(particle.diameter);
    delays.push(particle.delay);
    randomness.push(random());
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(origins, 3));
  geometry.setAttribute('aDestination', new THREE.Float32BufferAttribute(destinations, 3));
  geometry.setAttribute('aDiameter', new THREE.Float32BufferAttribute(diameters, 1));
  geometry.setAttribute('aDelay', new THREE.Float32BufferAttribute(delays, 1));
  geometry.setAttribute('aRandom', new THREE.Float32BufferAttribute(randomness, 1));

  const uniforms = {
    uTime: { value: 0 },
    uProgress: { value: 0 },
    uOpacity: { value: 0 },
    uPixelScale: { value: 800 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec3 aDestination;
      attribute float aDiameter;
      attribute float aDelay;
      attribute float aRandom;
      uniform float uTime;
      uniform float uProgress;
      uniform float uOpacity;
      uniform float uPixelScale;
      varying float vOpacity;
      varying float vRandom;
      void main() {
        ${motions[motion]}
        vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = clamp(aDiameter * uPixelScale / max(-mvPosition.z, .1), 1., 100.);
        vOpacity = strength * uOpacity;
        ${surface === 'spice' ? 'vOpacity *= 1. - smoothstep(.58, .68, gl_Position.y / gl_Position.w);' : ''}
        vRandom = aRandom;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying float vOpacity;
      varying float vRandom;
      void main() {
        vec2 p = gl_PointCoord * 2. - 1.;
        float r = length(p);
        float alpha = vOpacity * (1. - smoothstep(.79, 1., r));
        vec3 color;
        ${surfaces[surface]}
        if (alpha < .008) discard;
        gl_FragColor = vec4(color, alpha);
      }
    `,
  });
  const mesh = new THREE.Points(geometry, material);
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

export type ParticleSet = ReturnType<typeof particles>;
