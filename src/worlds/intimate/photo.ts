import * as THREE from 'three';
import type { AssetLibrary } from '../../core/assets';

/**
 * 17.3 → 18: the living-room « photo » (living_room.glb, orchestration/reports/astra-assets4.md).
 *
 * The room is rendered from its own cameras into a target, shown on a card laid in screen space
 * over the act's scene (so it gets the act's bloom and tone mapping):
 * - 17.3 (`present`): the card develops, large, left of the rules, framed by `photo_border`.
 * - 18 (`zoom`): the card grows to the full frame while the room camera pushes from
 *   `photo_camera` through the border onto the bag in the presenter's hand (`bag_center`); a depth
 *   of field melts the room into warm golden bokeh, and the bag lands exactly where step 18's open
 *   bag stands (`match`), so `fade` can cross-dissolve to it.
 *
 * The room is a still photograph: it is re-rendered only when the zoom moves or the size changes.
 */

const smooth = THREE.MathUtils.smoothstep;
const lerp = THREE.MathUtils.lerp;
/** The card on 17.3: centre and half-size in clip space, and a slight tilt (radians). */
const AT_REST = { cx: -0.405, cy: 0.035, half: 0.475, angle: -0.018 };

export class LivingPhoto {
  readonly state = {
    /** 17.3: develops in, 0 → 1. */
    present: 0,
    /** 18: the push into the photo, 0 → 1. */
    zoom: 0,
    /** 18: the cross-dissolve to the final frame, 1 → 0. */
    fade: 1,
  };
  readonly card: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly room = new THREE.Scene();
  private readonly lens = new THREE.PerspectiveCamera(31.4, 16 / 9, 0.05, 40);
  private readonly target: THREE.WebGLRenderTarget;
  private readonly from = { pos: new THREE.Vector3(), aim: new THREE.Vector3(), fov: 31.4 };
  private readonly to = { pos: new THREE.Vector3(), aim: new THREE.Vector3(), fov: 32.3, offX: 0, offY: 0 };
  private readonly bagBox = new THREE.Box3();
  private readonly bagCentre = new THREE.Vector3();
  private readonly bagAxis = new THREE.Vector3();
  private match: { cx: number; cy: number; h: number } | null = null;
  private solvedFor = '';
  private renderedFor = '';
  private readonly ok: boolean;
  private readonly v = new THREE.Vector3();
  private readonly aim = new THREE.Vector3();

  constructor(assets: AssetLibrary, environment: THREE.Texture) {
    this.target = new THREE.WebGLRenderTarget(16, 9, {
      type: THREE.HalfFloatType,
      samples: 4,
      depthTexture: new THREE.DepthTexture(16, 9),
    });
    this.card = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.cardMaterial());
    this.card.frustumCulled = false;
    this.card.renderOrder = 50;
    this.card.visible = false;

    const gltf = assets.get('living_room');
    this.ok = !!gltf;
    if (!gltf) return;
    this.room.add(gltf.scene);
    this.room.environment = environment;
    this.room.environmentIntensity = 0.55;
    this.room.background = new THREE.Color('#0b0709');
    // Only the foil pack carries live materials (the room's light is baked): a lamp-warm key.
    const key = new THREE.DirectionalLight('#ffd9a8', 2.2);
    key.position.set(1.6, 3.2, 3.0);
    const fill = new THREE.HemisphereLight('#ffe6cc', '#5a3a30', 0.9);
    this.room.add(key, fill);
    gltf.scene.updateMatrixWorld(true);

    const photo = gltf.scene.getObjectByName('photo_camera') as THREE.PerspectiveCamera;
    const close = gltf.scene.getObjectByName('bag_camera') as THREE.PerspectiveCamera;
    const hand = gltf.scene.getObjectByName('hand_bag')!;
    const centre = gltf.scene.getObjectByName('bag_center')!;
    photo.getWorldPosition(this.from.pos);
    this.from.fov = photo.fov;
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(photo.getWorldQuaternion(new THREE.Quaternion()));
    centre.getWorldPosition(this.bagCentre);
    this.from.aim.copy(this.from.pos).addScaledVector(forward, this.from.pos.distanceTo(this.bagCentre));
    this.bagBox.setFromObject(hand, true);
    this.bagBox.getCenter(this.to.aim);
    close.getWorldPosition(this.v);
    this.bagAxis.copy(this.v).sub(this.bagCentre).normalize();
    this.to.fov = close.fov;
    this.to.pos.copy(this.v);
  }

  /** Where step 18's bag stands in the frame: clip-space centre and height. */
  setMatch(cx: number, cy: number, h: number): void {
    this.match = { cx, cy, h };
    this.solvedFor = '';
  }

  setSize(width: number, height: number): void {
    this.target.setSize(width, height);
    this.target.depthTexture!.image.width = width;
    this.target.depthTexture!.image.height = height;
    this.lens.aspect = width / height;
    this.card.material.uniforms.uRes.value.set(width, height);
    this.renderedFor = '';
    this.solvedFor = '';
  }

  /** Compile the room and upload its textures before the show needs them. */
  prerender(renderer: THREE.WebGLRenderer): void {
    if (!this.ok) return;
    this.place(0);
    this.draw(renderer);
  }

  update(renderer: THREE.WebGLRenderer, time: number): void {
    const st = this.state;
    const u = this.card.material.uniforms;
    this.card.visible = this.ok && st.present > 0.002 && st.fade > 0.002;
    if (!this.card.visible) return;

    // Card: from its place beside the rules to the full frame, early in the push.
    const grow = smooth(st.zoom, 0, 0.42);
    const settle = smooth(st.present, 0, 1);
    u.uRect.value.set(
      lerp(AT_REST.cx, 0, grow),
      lerp(AT_REST.cy - (1 - settle) * 0.05, 0, grow),
      lerp(AT_REST.half * (0.965 + 0.035 * settle), 1, grow),
      lerp(AT_REST.half * (0.965 + 0.035 * settle), 1, grow),
    );
    u.uAngle.value = lerp(AT_REST.angle * (1 + (1 - settle) * 1.5), 0, grow);
    u.uDevelop.value = smooth(st.present, 0.12, 1);
    u.uAlpha.value = smooth(st.present, 0, 0.35) * st.fade;
    u.uShadow.value = 1 - grow;
    u.uBokeh.value = smooth(st.zoom, 0.38, 0.92);
    u.uMelt.value = smooth(st.zoom, 0.5, 1);
    u.uTime.value = time;

    const key = `${st.zoom.toFixed(5)}|${this.lens.aspect.toFixed(4)}|${this.target.width}`;
    if (key !== this.renderedFor) {
      this.place(st.zoom);
      this.draw(renderer);
      this.renderedFor = key;
    }
  }

  private solve(): void {
    const sig = `${this.lens.aspect}|${this.match?.cx}|${this.match?.cy}|${this.match?.h}`;
    if (sig === this.solvedFor) return;
    this.solvedFor = sig;
    const m = this.match ?? { cx: 0, cy: -0.1, h: 0.75 };
    // Distance along the close-up axis at which the pack is as tall on screen as step 18's bag.
    const height = this.bagBox.max.y - this.bagBox.min.y;
    const tan = Math.tan(THREE.MathUtils.degToRad(this.to.fov) / 2);
    const distance = height / (m.h * tan);
    this.to.pos.copy(this.to.aim).addScaledVector(this.bagAxis, distance);
    // Then shift the lens (not the camera) so the pack sits where step 18's bag does.
    this.lens.position.copy(this.to.pos);
    this.lens.fov = this.to.fov;
    this.lens.clearViewOffset();
    this.lens.lookAt(this.to.aim);
    this.lens.updateMatrixWorld();
    this.lens.updateProjectionMatrix();
    this.v.copy(this.to.aim).project(this.lens);
    this.to.offX = (this.v.x - m.cx) / 2;
    this.to.offY = (m.cy - this.v.y) / 2;
  }

  private place(zoom: number): void {
    this.solve();
    const k = smooth(zoom, 0.06, 1);
    // Ease the aim a little ahead of the position: the eye finds the bag, then the lens follows.
    const a = smooth(zoom, 0.02, 0.8);
    this.lens.position.lerpVectors(this.from.pos, this.to.pos, k);
    this.aim.lerpVectors(this.from.aim, this.to.aim, a);
    this.lens.fov = lerp(this.from.fov, this.to.fov, k);
    this.lens.lookAt(this.aim);
    const s = smooth(zoom, 0.3, 1);
    const aspect = this.lens.aspect;
    if (s > 0) this.lens.setViewOffset(aspect, 1, this.to.offX * s * aspect, this.to.offY * s, aspect, 1);
    else this.lens.clearViewOffset();
    this.lens.updateProjectionMatrix();
    this.lens.updateMatrixWorld();
    const u = this.card.material.uniforms;
    // The pack's distance from the lens, where the focus sits.
    u.uFocus.value = this.v.copy(this.to.aim).applyMatrix4(this.lens.matrixWorldInverse).z * -1;
    u.uNear.value = this.lens.near;
    u.uFar.value = this.lens.far;
  }

  private draw(renderer: THREE.WebGLRenderer): void {
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(this.room, this.lens);
    renderer.setRenderTarget(previous);
  }

  private cardMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uImage: { value: this.target.texture },
        uDepth: { value: this.target.depthTexture },
        uRes: { value: new THREE.Vector2(16, 9) },
        uRect: { value: new THREE.Vector4(0, 0, 1, 1) },
        uAngle: { value: 0 },
        uAlpha: { value: 0 },
        uDevelop: { value: 0 },
        uShadow: { value: 1 },
        uBokeh: { value: 0 },
        uMelt: { value: 0 },
        uFocus: { value: 1 },
        uNear: { value: 0.05 },
        uFar: { value: 40 },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        uniform vec4 uRect;
        uniform float uAngle;
        uniform vec2 uRes;
        varying vec2 vLocal;
        const float PAD = 0.16;
        void main() {
          vec2 local = position.xy * (1.0 + PAD);
          vLocal = local;
          vec2 px = local * uRect.zw * uRes * 0.5;
          float c = cos(uAngle), s = sin(uAngle);
          px = mat2(c, s, -s, c) * px;
          gl_Position = vec4(px / (uRes * 0.5) + uRect.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uImage, uDepth;
        uniform vec2 uRes;
        uniform vec4 uRect;
        uniform float uAlpha, uDevelop, uShadow, uBokeh, uMelt, uFocus, uNear, uFar, uTime;
        varying vec2 vLocal;

        float metres(vec2 uv) {
          float z = texture2D(uDepth, uv).x * 2.0 - 1.0;
          return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear));
        }
        float blurOf(vec2 uv) {
          // In focus on the pack (a few centimetres either side): the face behind it already melts.
          return smoothstep(0.03, 0.2, abs(metres(uv) - uFocus));
        }

        void main() {
          vec2 edge = abs(vLocal) - 1.0;
          float outside = max(edge.x, edge.y);
          if (outside > 0.0) {
            // A soft shadow under the print, gone once it fills the frame.
            vec2 px = max(edge, 0.0) * uRect.zw * uRes * 0.5;
            float d = length(px) / uRes.y;
            float shade = exp(-d * 38.0) * 0.55 * uShadow;
            gl_FragColor = vec4(vec3(0.0), shade * uAlpha);
            return;
          }
          vec2 uv = vLocal * 0.5 + 0.5;
          vec3 col = texture2D(uImage, uv).rgb;
          float blur = 0.0;
          if (uBokeh > 0.001) {
            blur = blurOf(uv);
            float radius = uBokeh * blur * 0.028 * uRes.y;
            if (radius > 0.5) {
              // Golden-angle disc; bright samples weigh more, so the lamp and the window bloom into discs.
              vec3 sum = vec3(0.0);
              float weight = 0.0;
              for (int i = 0; i < 40; i++) {
                float f = float(i) + 0.5;
                float r = sqrt(f / 40.0) * radius;
                float a = f * 2.39996;
                vec2 o = vec2(cos(a), sin(a)) * r / uRes;
                vec3 c = texture2D(uImage, uv + o).rgb;
                float reach = uBokeh * blurOf(uv + o) * 0.028 * uRes.y;
                float w = smoothstep(r - 2.0, r + 0.5, reach + 1.0) * (1.0 + 3.0 * dot(c, vec3(0.3, 0.55, 0.15)));
                sum += c * w;
                weight += w;
              }
              col = mix(col, sum / max(weight, 1e-4), smoothstep(0.5, 2.5, radius));
            }
          }
          // The room melts into warm gold and sinks towards the dark of the last frame; the pack stays.
          float l = dot(col, vec3(0.3, 0.55, 0.15));
          vec3 gold = vec3(1.0, 0.62, 0.26) * (0.15 + l * 1.4);
          col = mix(col, mix(col, gold, 0.75) * mix(1.0, 0.4, uMelt), uMelt * blur);

          // A print developing: warm ivory first, the evening comes through.
          vec3 paper = vec3(0.93, 0.83, 0.67);
          col = mix(paper * (0.85 + 0.1 * uv.y), col, uDevelop);
          // Held still, but alive: the lamp light breathes a little.
          col *= 1.0 + 0.025 * sin(uTime * 0.9) * (1.0 - uMelt);
          gl_FragColor = vec4(col, uAlpha);
        }
      `,
    });
  }
}
