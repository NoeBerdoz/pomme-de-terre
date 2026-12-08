import * as THREE from 'three';
import { World } from '../../core/world';
import type { WorldContext } from '../../core/types';
import { BloomEffect, KernelSize, ToneMappingEffect, ToneMappingMode } from 'postprocessing';
import { ALERT, BAG_HEIGHT, FILL_Y, chipPile, preparePackedChips, scanBag, specimenLook } from './specimen';
import '../../styles/worlds/forensic.css';

const CYAN = new THREE.Color('#43e6f5');
const LOWER = -BAG_HEIGHT / 2;
const UPPER = BAG_HEIGHT / 2;

function linework(segments: number[], color: THREE.Color, opacity: number): THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial> {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(segments, 3));
  return new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({
    color, opacity, transparent: true, depthWrite: false,
  }));
}

function measuredFrame(): THREE.Group {
  const frame = new THREE.Group();
  const corners: number[] = [];
  const ticks: number[] = [];
  for (const side of [-1, 1]) {
    for (const level of [-1, 1]) {
      const x = side * 0.137;
      const y = level * 0.166;
      corners.push(x, y, 0, x - side * 0.020, y, 0, x, y, 0, x, y - level * 0.029, 0);
    }
  }
  for (let i = 0; i <= 32; i++) {
    const y = LOWER + i * (UPPER - LOWER) / 32;
    ticks.push(0.145, y, 0, 0.145 + (i % 5 === 0 ? 0.012 : 0.005), y, 0);
  }
  for (let i = 0; i <= 24; i++) {
    const x = -0.12 + i * 0.010;
    ticks.push(x, -0.180, 0, x, -0.180 - (i % 4 === 0 ? 0.009 : 0.004), 0);
  }
  frame.add(linework(corners, CYAN, 0.82), linework(ticks, CYAN, 0.43));
  return frame;
}

function scannerBackdrop(): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const background = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 1.2),
    new THREE.ShaderMaterial({
      uniforms: {
        uLight: { value: 1 },
        uAlert: { value: 0 },
        uCenter: { value: -0.2 },
      },
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec2 vPosition;
        void main() {
          vPosition = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uLight, uAlert, uCenter;
        varying vec2 vPosition;
        float grid(vec2 p) {
          vec2 dist = abs(fract(p - 0.5) - 0.5) / max(fwidth(p), vec2(0.00001));
          return 1.0 - smoothstep(0.10, 0.95, min(dist.x, dist.y));
        }
        void main() {
          vec2 p = vPosition - vec2(uCenter, -0.031);
          float well = exp(-dot(p * vec2(4.9, 3.45), p * vec2(4.9, 3.45)));
          float side = smoothstep(0.005, 0.09, 0.24 - abs(p.x));
          float gridLight = (0.39 * grid(p * 78.0) + 0.61 * grid(p * 13.0)) * well * side;
          float rails = exp(-abs(abs(p.x) - 0.242) * 520.0) * exp(-abs(p.y) * 5.0);
          float aperture = smoothstep(0.67, 0.98, 1.0 - abs(p.x) * 2.3) * well;
          vec3 col = vec3(0.0012, 0.0021, 0.004);
          col += (vec3(0.008, 0.031, 0.044) * aperture + vec3(0.012, 0.075, 0.098) * (gridLight + 0.28 * rails)) * uLight;
          col += vec3(0.034, 0.0014, 0.003) * well * smoothstep(-0.04, 0.2, p.y) * uAlert * uLight;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    }),
  );
  background.position.z = -0.23;
  return background;
}

function laserPlane(): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const geometry = new THREE.PlaneGeometry(0.37, 0.148).rotateX(-Math.PI / 2);
  return new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: { uIntensity: { value: 0 }, uColor: { value: CYAN } },
    side: THREE.DoubleSide,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        float edge = exp(-abs(vUv.y - 0.94) * 131.0);
        float falloff = smoothstep(0.0, 0.14, vUv.x) * smoothstep(0.0, 0.14, 1.0 - vUv.x);
        gl_FragColor = vec4(uColor * (1.4 + 3.2 * edge), (0.18 + edge * 0.78) * falloff * uIntensity);
      }
    `,
  }));
}

export class ForensicWorld extends World {
  readonly id = 'forensic' as const;
  private look = specimenLook(-0.175);
  private state = { light: 0.23, beam: 0, verdict: 0, evidence: 0, fill: 0, alarm: 0 };
  private station = new THREE.Group();
  private background = scannerBackdrop();
  private frame = measuredFrame();
  private laser = laserPlane();
  private planeGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.025), new THREE.ShaderMaterial({
    uniforms: { uGain: { value: 0 }, uTint: { value: CYAN } },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTint;
      uniform float uGain;
      varying vec2 vUv;
      void main() {
        float x = 1.0 - smoothstep(0.72, 1.0, abs(vUv.x * 2.0 - 1.0));
        float y = abs(vUv.y - 0.5);
        float glow = exp(-y * 12.0) * 0.22 + exp(-y * 96.0) * 0.85;
        gl_FragColor = vec4(uTint * 2.7, x * glow * uGain);
      }
    `,
  }));
  private level = linework([-0.133, FILL_Y, 0, 0.163, FILL_Y, 0,
    -0.133, FILL_Y - 0.008, 0, -0.133, FILL_Y + 0.008, 0,
    0.163, FILL_Y - 0.008, 0, 0.163, FILL_Y + 0.008, 0], CYAN, 0);

  async build(ctx: WorldContext): Promise<void> {
    const variants = await preparePackedChips(ctx.assets);
    this.camera.fov = 34;
    this.camera.position.set(0, 0.015, 0.75);
    this.camera.lookAt(0, 0, 0);
    this.station.position.y = -0.026;
    this.station.rotation.y = -0.14;
    this.station.rotation.x = 0.09;
    this.frame.position.z = 0.052;
    this.level.position.z = 0.058;
    this.level.renderOrder = 5;
    this.laser.renderOrder = 6;
    this.planeGlow.position.z = 0.075;
    this.planeGlow.renderOrder = 7;
    this.station.add(scanBag(ctx.assets, this.look, CYAN), chipPile(variants, this.look, false, true),
      this.frame, this.laser, this.planeGlow, this.level);
    this.scene.add(this.background, this.station);

    this.beat('s10-scan', (tl, at) => {
      tl.to(this.state, { light: 1, duration: 0.75, ease: 'power2.out' }, at + 0.98);
      tl.to(this.state, { beam: 1, duration: 0.40, ease: 'power2.out' }, at + 1.58);
      tl.to(this.look.scan, { value: 0.180, duration: 3.74, ease: 'sine.inOut' }, at + 1.82);
      tl.to(this.state, { fill: 1, duration: 0.68, ease: 'power2.out' }, at + 3.86);
      tl.to(this.state, { beam: 0, duration: 0.66, ease: 'power2.out' }, at + 5.30);
    });
    this.beat('s10-verdict', (tl, at) => {
      tl.to(this.state, { verdict: 1, duration: 0.90, ease: 'power2.inOut' }, at + 0.13);
      tl.to(this.state, { alarm: 0.7, duration: 0.17 }, at + 0.23);
      tl.to(this.state, { alarm: 0, duration: 0.70 }, at + 0.40);
    }, 2.65);
    this.beat('s11', (tl, at) => {
      tl.to(this.state, { evidence: 1, verdict: 0, fill: 0.26, duration: 1.7, ease: 'sine.inOut' }, at);
    });
  }

  update(_dt: number, time: number): void {
    const { beam, evidence, fill, verdict, light, alarm } = this.state;
    const gain = light * (1 - evidence * (0.86 + 0.045 * Math.sin(time * 1.6)));
    const flicker = 0.98 + Math.sin(time * 7.6) * 0.02;
    const x = -0.171 * Math.min(1, this.camera.aspect / (16 / 9));
    this.station.position.set(x * (1 - evidence * 0.70), -0.026 - evidence * 0.048, -evidence * 0.035);
    this.station.scale.setScalar(1 - evidence * 0.19);
    this.look.light.value = gain * flicker;
    this.look.alert.value = verdict * (0.98 + 0.02 * Math.sin(time * 1.9));
    this.look.scanLight.value = beam;
    this.background.material.uniforms.uLight.value = gain * (1 - evidence * 0.48);
    this.background.material.uniforms.uAlert.value = verdict * 0.74 + alarm * 0.35;
    this.background.material.uniforms.uCenter.value = this.station.position.x * 1.3;
    this.laser.position.y = this.look.scan.value;
    this.laser.material.uniforms.uIntensity.value = beam;
    this.laser.visible = beam > 0.001;
    this.planeGlow.position.y = this.look.scan.value;
    this.planeGlow.material.uniforms.uGain.value = beam;
    this.planeGlow.visible = this.laser.visible;
    this.frame.children.forEach((line, i) => {
      ((line as THREE.LineSegments).material as THREE.LineBasicMaterial).opacity = gain * (i === 0 ? 0.82 : 0.43);
    });
    this.level.material.color.copy(CYAN).lerp(ALERT, verdict);
    this.level.material.opacity = fill * gain;
  }

  onBeat(id: string): void {
    document.getElementById('overlay')?.classList.toggle('forensic-verdict', id === 's10-verdict');
  }

  createEffects() {
    return [
      new BloomEffect({ mipmapBlur: false, resolutionScale: 0.25, kernelSize: KernelSize.SMALL, luminanceThreshold: 0.45, intensity: 0.55 }),
      new ToneMappingEffect({ mode: ToneMappingMode.AGX }),
    ];
  }
}
