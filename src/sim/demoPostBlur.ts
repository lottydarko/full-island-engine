// Fullscreen separable Gaussian motion-blur pass for the demo layer.
// Leaves src/fps/ completely untouched — consumes PlayerKit's exported
// cameraMotionX, cameraMotionY, and speedBlur signals every frame, derives
// the missing jump/airborne vertical velocity blur demo-side, and applies a
// true 2-pass separable 9-tap Gaussian kernel at half resolution with a
// sharp center crosshair zone, edge-weighted radial speed rush, 1-2 frame
// recoil micro-smear (zero extra camera shake), and near-zero blur in ADS.

import * as THREE from 'three';

export interface DemoPostBlurInput {
  dt: number;
  /** PlayerKitState.cameraMotionX (kit range ~[-0.0115, +0.0115]) */
  cameraMotionX: number;
  /** PlayerKitState.cameraMotionY (kit range ~[-0.0105, +0.0105]) */
  cameraMotionY: number;
  /** PlayerKitState.speedBlur ([0, 1] from slide / sprint / wall-run) */
  speedBlur: number;
  /** Player vertical velocity in m/s (demo-derived from camera/player Y delta) */
  verticalVel: number;
  /** Whether the player is grounded */
  isGrounded: boolean;
  /** True while anchored to a wall/ledge/arm-climb (suppresses free-fall blur) */
  isAnchoredClimb: boolean;
  /** Aim-down-sights blend [0, 1]; near-zero blur at 1.0 */
  adsBlend: number;
  /** Active camera aspect ratio (width / height) */
  aspect: number;
  /** 1M Walker Mauling critical-state concussion tunnel-vision [0, 1]. */
  criticalPulse01?: number;
}

export interface DemoPostBlurDebugState {
  turnX: number;
  turnY: number;
  turnMag: number;
  jumpBlur: number;
  speedBlur: number;
  recoilPulse: number;
  adsScale: number;
  totalBlur: number;
  passesActive: boolean;
  halfWidth: number;
  halfHeight: number;
}

const KIT_MOTION_X_MAX = 0.0115;
const KIT_MOTION_Y_MAX = 0.0105;
const TURN_DEADZONE = 0.045;
const MAX_HALF_RES_STEP_TEXELS = 2.75; // 4 taps * 2.75 = 11 half-res px (~22 full-res px max)
const SKIP_BLUR_EPS = 0.002;

const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// True 9-tap separable Gaussian kernel (sigma ~= 1.85 across offsets -4..+4).
// Weights sum strictly to 1.000000 for energy conservation in linear HDR space.
const GAUSSIAN_9TAP_FRAG = /* glsl */ `
precision highp float;

uniform sampler2D tInput;
uniform vec2 uStepUv;

varying vec2 vUv;

void main() {
  const float w0 = 0.20416369;
  const float w1 = 0.18017382;
  const float w2 = 0.12383154;
  const float w3 = 0.06628225;
  const float w4 = 0.02763055;

  vec2 d1 = uStepUv;
  vec2 d2 = uStepUv * 2.0;
  vec2 d3 = uStepUv * 3.0;
  vec2 d4 = uStepUv * 4.0;

  vec3 acc = texture2D(tInput, vUv).rgb * w0;
  acc += (texture2D(tInput, clamp(vUv + d1, 0.001, 0.999)).rgb +
          texture2D(tInput, clamp(vUv - d1, 0.001, 0.999)).rgb) * w1;
  acc += (texture2D(tInput, clamp(vUv + d2, 0.001, 0.999)).rgb +
          texture2D(tInput, clamp(vUv - d2, 0.001, 0.999)).rgb) * w2;
  acc += (texture2D(tInput, clamp(vUv + d3, 0.001, 0.999)).rgb +
          texture2D(tInput, clamp(vUv - d3, 0.001, 0.999)).rgb) * w3;
  acc += (texture2D(tInput, clamp(vUv + d4, 0.001, 0.999)).rgb +
          texture2D(tInput, clamp(vUv - d4, 0.001, 0.999)).rgb) * w4;

  gl_FragColor = vec4(acc, 1.0);
}
`;

// Full-res composite: preserves sharp crosshair center, blends separable
// Gaussian turn + jump/fall + recoil micro-smear, layers edge-weighted radial
// speed blur along the periphery, and finishes with Three.js's exact ACES
// Filmic tone mapping and sRGB output color space conversion.
const COMPOSITE_FRAG = /* glsl */ `
precision highp float;

uniform sampler2D tSharp;
uniform sampler2D tBlur;
uniform float uTurnAmt;
uniform float uJumpAmt;
uniform float uSpeedAmt;
uniform float uRecoilAmt;
uniform float uAspect;
uniform float uBlurActive;
uniform float uTime;
uniform float uCriticalAmt;

varying vec2 vUv;

float hashGrain(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec3 sharp = texture2D(tSharp, vUv).rgb;
  vec3 color = sharp;

  vec2 fromCenter = vUv - vec2(0.5);
  vec2 aspectDelta = vec2(fromCenter.x * uAspect, fromCenter.y);
  float dist = length(aspectDelta);

  if (uBlurActive > 0.5) {
    // Center crosshair zone stays sharpest; periphery takes full Gaussian + radial rush.
    float turnMask   = mix(0.26, 1.0, smoothstep(0.08, 0.50, dist));
    float jumpMask   = mix(0.16, 1.0, smoothstep(0.10, 0.56, dist));
    float speedMask  = smoothstep(0.16, 0.66, dist);
    float recoilMask = mix(0.22, 0.82, smoothstep(0.08, 0.44, dist));

    vec3 blurred = texture2D(tBlur, vUv).rgb;

    // Edge-weighted radial speed component (sprint / slide / wall-run)
    float radialAmt = uSpeedAmt * speedMask;
    if (radialAmt > 0.004) {
      vec2 radStep = fromCenter * (radialAmt * 0.042);
      vec3 r0 = texture2D(tBlur, clamp(vUv - radStep * 0.45, 0.001, 0.999)).rgb;
      vec3 r1 = texture2D(tBlur, clamp(vUv - radStep * 0.95, 0.001, 0.999)).rgb;
      vec3 r2 = texture2D(tBlur, clamp(vUv + radStep * 0.40, 0.001, 0.999)).rgb;
      vec3 radialCol = blurred * 0.34 + r0 * 0.28 + r1 * 0.22 + r2 * 0.16;
      blurred = mix(blurred, radialCol, clamp(radialAmt * 1.15, 0.0, 1.0));
    }

    float weight = clamp(
      uTurnAmt   * turnMask   * 0.88 +
      uJumpAmt   * jumpMask   * 0.78 +
      uSpeedAmt  * speedMask  * 0.72 +
      uRecoilAmt * recoilMask * 0.38,
      0.0,
      0.92
    );
    color = mix(sharp, blurred, weight);
  }

  // Subtle gritty horror mood pass: soft peripheral vignette + fine film grain (rendered under HUD)
  float vig = mix(1.0, 0.72, smoothstep(0.36, 1.02, dist));
  color *= vig;
  if (uCriticalAmt > 0.01) {
    float beat = 0.55 + 0.45 * sin(uTime * 5.2);
    float critVig = mix(1.0, 0.16, smoothstep(0.20, 0.72, dist) * clamp(uCriticalAmt, 0.0, 1.0) * (0.76 + 0.24 * beat));
    color *= critVig;
    color = mix(color, color * vec3(1.18, 0.44, 0.40), smoothstep(0.28, 0.85, dist) * uCriticalAmt * 0.42);
  }
  float g = hashGrain(gl_FragCoord.xy + vec2(fract(uTime * 17.3) * 193.0, fract(uTime * 29.1) * 241.0)) - 0.5;
  color = max(vec3(0.0), color + g * 0.014);

  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Pure numeric solver for the demo Gaussian blur signals (shared by the
 * WebGL pass and headless verification tests, zero allocations).
 */
export class DemoPostBlurSignalState {
  public turnX = 0;
  public turnY = 0;
  public turnMag = 0;
  public jumpBlur = 0;
  public speedBlur = 0;
  public recoilPulse = 0;
  public adsScale = 1;
  public totalBlur = 0;

  // Axis & half-res texel step per tap for the 2 separable 9-tap passes
  public axis1X = 1;
  public axis1Y = 0;
  public step1Texels = 0;
  public axis2X = 0;
  public axis2Y = 1;
  public step2Texels = 0;

  private rawRecoilPulse = 0;

  /**
   * Injects a 1-2 frame vertical micro-smear on weapon fire recoil spike.
   * Does NOT touch camera rotation/shake — kit recoil owns camera shake.
   */
  public triggerRecoilMicroSmear(strength = 0.28): void {
    this.rawRecoilPulse = Math.min(0.45, Math.max(this.rawRecoilPulse, strength));
  }

  public reset(): void {
    this.turnX = 0;
    this.turnY = 0;
    this.turnMag = 0;
    this.jumpBlur = 0;
    this.speedBlur = 0;
    this.recoilPulse = 0;
    this.rawRecoilPulse = 0;
    this.adsScale = 1;
    this.totalBlur = 0;
    this.step1Texels = 0;
    this.step2Texels = 0;
  }

  public update(input: DemoPostBlurInput): void {
    const dt = Math.min(0.05, Math.max(0.001, input.dt));

    // ADS cuts all blur to near-zero (steady scoped/ADS view)
    const adsClamped = THREE.MathUtils.clamp(input.adsBlend, 0, 1);
    const adsScale = 1.0 - adsClamped * 0.95;
    this.adsScale = adsScale;

    // 1. TURN BLUR from PlayerKit's cameraMotionX / cameraMotionY
    const normX = THREE.MathUtils.clamp(input.cameraMotionX / KIT_MOTION_X_MAX, -1, 1);
    const normY = THREE.MathUtils.clamp(input.cameraMotionY / KIT_MOTION_Y_MAX, -1, 1);
    const rawTurnMag = Math.hypot(normX, normY);
    // Smooth deadzone ensures zero haze when camera is still
    const shapedTurnMag = smoothstep(TURN_DEADZONE, 0.95, rawTurnMag);
    const dirScale = rawTurnMag > 1e-4 ? shapedTurnMag / rawTurnMag : 0;
    const targetTurnX = normX * dirScale * adsScale;
    const targetTurnY = normY * dirScale * adsScale;

    // Fast ramp up on camera whip, brisk clean return to zero when still
    const turnRate = shapedTurnMag > this.turnMag ? 28 : 20;
    const turnAlpha = 1 - Math.exp(-turnRate * dt);
    this.turnX = THREE.MathUtils.lerp(this.turnX, targetTurnX, turnAlpha);
    this.turnY = THREE.MathUtils.lerp(this.turnY, targetTurnY, turnAlpha);
    this.turnMag = Math.hypot(this.turnX, this.turnY);
    if (this.turnMag < 0.0012) {
      this.turnX = 0;
      this.turnY = 0;
      this.turnMag = 0;
    }

    // 2. JUMP / AIRBORNE BLUR (demo-derived from vertical velocity + airborne state)
    let targetJump = 0;
    if (!input.isGrounded && !input.isAnchoredClimb) {
      const vy = input.verticalVel;
      // Upward launch bloom (peaks at jump launch ~6.5-8 m/s) + fall speed bloom (builds smoothly)
      const launchTerm = vy > 0 ? smoothstep(1.5, 7.2, vy) * 0.68 : 0;
      const fallTerm = vy < 0 ? smoothstep(1.8, 11.2, -vy) * 0.96 : 0;
      targetJump = Math.min(1, Math.max(launchTerm, fallTerm)) * adsScale;
    }
    // Smooth rise in air, crisp ease-out on landing
    const jumpRate = targetJump > this.jumpBlur ? 13 : 16;
    this.jumpBlur = THREE.MathUtils.lerp(
      this.jumpBlur,
      targetJump,
      1 - Math.exp(-jumpRate * dt),
    );
    if (this.jumpBlur < 0.0012 && targetJump === 0) {
      this.jumpBlur = 0;
    }

    // 3. SPEED BLUR from kit's speedBlur (slide / sprint / wall-run)
    const targetSpeed = THREE.MathUtils.clamp(input.speedBlur, 0, 1) * adsScale;
    const speedRate = targetSpeed > this.speedBlur ? 14 : 12;
    this.speedBlur = THREE.MathUtils.lerp(
      this.speedBlur,
      targetSpeed,
      1 - Math.exp(-speedRate * dt),
    );
    if (this.speedBlur < 0.0012 && targetSpeed === 0) {
      this.speedBlur = 0;
    }

    // 4. RECOIL 1-2 FRAME MICRO-SMEAR (~0.025 s fast decay, zero extra camera shake)
    this.rawRecoilPulse *= Math.exp(-52 * dt);
    if (this.rawRecoilPulse < 0.003) this.rawRecoilPulse = 0;
    this.recoilPulse = this.rawRecoilPulse * adsScale;

    this.totalBlur = Math.max(
      this.turnMag,
      this.jumpBlur,
      this.speedBlur,
      this.recoilPulse,
    );

    if (this.totalBlur < SKIP_BLUR_EPS) {
      this.step1Texels = 0;
      this.step2Texels = 0;
      return;
    }

    // Configure separable 2-pass Gaussian axes & bounded half-res step sizes
    if (this.turnMag > 0.005) {
      // Pass 1 smears strictly along the camera whip direction
      this.axis1X = this.turnX / this.turnMag;
      this.axis1Y = this.turnY / this.turnMag;
      this.step1Texels = THREE.MathUtils.clamp(
        this.turnMag * 2.55 + this.speedBlur * 0.65,
        0,
        MAX_HALF_RES_STEP_TEXELS,
      );

      // Pass 2 handles vertical airborne/recoil bloom if present, else orthogonal softness
      const vertNeed = this.jumpBlur + this.recoilPulse;
      if (vertNeed > 0.015) {
        this.axis2X = 0;
        this.axis2Y = 1;
        this.step2Texels = THREE.MathUtils.clamp(
          this.jumpBlur * 2.25 + this.recoilPulse * 1.1 + this.speedBlur * 0.6,
          0,
          MAX_HALF_RES_STEP_TEXELS,
        );
      } else {
        this.axis2X = -this.axis1Y;
        this.axis2Y = this.axis1X;
        this.step2Texels = THREE.MathUtils.clamp(
          this.speedBlur * 0.85 + this.turnMag * 0.14,
          0,
          2.0,
        );
      }
    } else {
      // No turn: Pass 1 = horizontal softness, Pass 2 = vertical jump/fall/recoil bloom
      this.axis1X = 1;
      this.axis1Y = 0;
      this.step1Texels = THREE.MathUtils.clamp(
        this.speedBlur * 0.95 + this.jumpBlur * 0.30,
        0,
        2.1,
      );
      this.axis2X = 0;
      this.axis2Y = 1;
      this.step2Texels = THREE.MathUtils.clamp(
        this.jumpBlur * 2.30 + this.recoilPulse * 1.2 + this.speedBlur * 0.95,
        0,
        MAX_HALF_RES_STEP_TEXELS,
      );
    }
  }
}

export class DemoPostBlur {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly sceneRT: THREE.WebGLRenderTarget;
  private readonly blurRT_A: THREE.WebGLRenderTarget;
  private readonly blurRT_B: THREE.WebGLRenderTarget;

  private readonly quadGeo: THREE.PlaneGeometry;
  private readonly orthoCam: THREE.OrthographicCamera;

  private readonly blurSceneA: THREE.Scene;
  private readonly blurMatA: THREE.ShaderMaterial;
  private readonly blurSceneB: THREE.Scene;
  private readonly blurMatB: THREE.ShaderMaterial;
  private readonly compositeScene: THREE.Scene;
  private readonly compositeMat: THREE.ShaderMaterial;

  private readonly signals = new DemoPostBlurSignalState();
  private readonly step1Vec = new THREE.Vector2();
  private readonly step2Vec = new THREE.Vector2();
  private readonly debugSnap: DemoPostBlurDebugState = {
    turnX: 0,
    turnY: 0,
    turnMag: 0,
    jumpBlur: 0,
    speedBlur: 0,
    recoilPulse: 0,
    adsScale: 1,
    totalBlur: 0,
    passesActive: false,
    halfWidth: 1,
    halfHeight: 1,
  };

  private fullW = 1;
  private fullH = 1;
  private halfW = 1;
  private halfH = 1;
  private grainClockSec = 0;
  private disposed = false;

  constructor(
    renderer: THREE.WebGLRenderer,
    cssWidth: number,
    cssHeight: number,
    pixelRatio: number,
  ) {
    this.renderer = renderer;

    // Prefer HalfFloatType linear HDR render targets when supported by WebGL2
    // so ACESFilmicToneMapping + Gaussian blur operate in true linear HDR space.
    const gl = renderer.getContext();
    const supportsHalfFloatRT =
      renderer.capabilities.isWebGL2 &&
      Boolean(
        gl.getExtension('EXT_color_buffer_float') ||
          gl.getExtension('EXT_color_buffer_half_float'),
      );
    const texType = supportsHalfFloatRT ? THREE.HalfFloatType : THREE.UnsignedByteType;

    const clampedDpr = Math.min(2, Math.max(1, pixelRatio));
    this.fullW = Math.max(1, Math.round(cssWidth * clampedDpr));
    this.fullH = Math.max(1, Math.round(cssHeight * clampedDpr));
    this.halfW = Math.max(1, Math.floor(this.fullW * 0.5));
    this.halfH = Math.max(1, Math.floor(this.fullH * 0.5));

    this.sceneRT = new THREE.WebGLRenderTarget(this.fullW, this.fullH, {
      type: texType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
      stencilBuffer: false,
      samples: 0,
    });
    this.sceneRT.texture.colorSpace = THREE.NoColorSpace;

    const halfOpts: THREE.RenderTargetOptions = {
      type: texType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: false,
      stencilBuffer: false,
      samples: 0,
    };
    this.blurRT_A = new THREE.WebGLRenderTarget(this.halfW, this.halfH, halfOpts);
    this.blurRT_A.texture.colorSpace = THREE.NoColorSpace;
    this.blurRT_B = new THREE.WebGLRenderTarget(this.halfW, this.halfH, halfOpts);
    this.blurRT_B.texture.colorSpace = THREE.NoColorSpace;

    this.quadGeo = new THREE.PlaneGeometry(2, 2);
    this.orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.blurMatA = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: GAUSSIAN_9TAP_FRAG,
      uniforms: {
        tInput: { value: this.sceneRT.texture },
        uStepUv: { value: this.step1Vec },
      },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.blurSceneA = new THREE.Scene();
    this.blurSceneA.add(new THREE.Mesh(this.quadGeo, this.blurMatA));

    this.blurMatB = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: GAUSSIAN_9TAP_FRAG,
      uniforms: {
        tInput: { value: this.blurRT_A.texture },
        uStepUv: { value: this.step2Vec },
      },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.blurSceneB = new THREE.Scene();
    this.blurSceneB.add(new THREE.Mesh(this.quadGeo, this.blurMatB));

    this.compositeMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: COMPOSITE_FRAG,
      uniforms: {
        tSharp: { value: this.sceneRT.texture },
        tBlur: { value: this.blurRT_B.texture },
        uTurnAmt: { value: 0 },
        uJumpAmt: { value: 0 },
        uSpeedAmt: { value: 0 },
        uRecoilAmt: { value: 0 },
        uAspect: { value: this.fullW / this.fullH },
        uBlurActive: { value: 0 },
        uTime: { value: 0 },
        uCriticalAmt: { value: 0 },
      },
      depthTest: false,
      depthWrite: false,
      // Applies renderer.toneMapping (ACESFilmic) + outputColorSpace (sRGB) once on final output
      toneMapped: true,
    });
    this.compositeScene = new THREE.Scene();
    this.compositeScene.add(new THREE.Mesh(this.quadGeo, this.compositeMat));
  }

  public setSize(cssWidth: number, cssHeight: number, pixelRatio: number): void {
    if (this.disposed) return;
    const clampedDpr = Math.min(2, Math.max(1, pixelRatio));
    const nextFullW = Math.max(1, Math.round(cssWidth * clampedDpr));
    const nextFullH = Math.max(1, Math.round(cssHeight * clampedDpr));
    if (nextFullW === this.fullW && nextFullH === this.fullH) return;

    this.fullW = nextFullW;
    this.fullH = nextFullH;
    this.halfW = Math.max(1, Math.floor(this.fullW * 0.5));
    this.halfH = Math.max(1, Math.floor(this.fullH * 0.5));

    this.sceneRT.setSize(this.fullW, this.fullH);
    this.blurRT_A.setSize(this.halfW, this.halfH);
    this.blurRT_B.setSize(this.halfW, this.halfH);
    this.compositeMat.uniforms.uAspect.value = this.fullW / this.fullH;
  }

  public triggerRecoilMicroSmear(strength = 0.28): void {
    this.signals.triggerRecoilMicroSmear(strength);
  }

  public resetSignals(): void {
    this.signals.reset();
  }

  public render(
    scene: THREE.Scene,
    camera: THREE.Camera,
    input: DemoPostBlurInput,
  ): void {
    if (this.disposed) return;

    this.signals.update(input);
    const s = this.signals;
    const passesActive = s.totalBlur >= SKIP_BLUR_EPS;

    // Pass 0: Render scene into full-res linear HDR target
    this.renderer.setRenderTarget(this.sceneRT);
    this.renderer.render(scene, camera);

    if (passesActive) {
      const invHalfW = 1 / this.halfW;
      const invHalfH = 1 / this.halfH;

      // Pass 1: Half-res 9-tap Gaussian along primary (turn/horizontal) axis
      this.step1Vec.set(
        s.axis1X * s.step1Texels * invHalfW,
        s.axis1Y * s.step1Texels * invHalfH,
      );
      this.renderer.setRenderTarget(this.blurRT_A);
      this.renderer.render(this.blurSceneA, this.orthoCam);

      // Pass 2: Half-res 9-tap Gaussian along vertical / orthogonal axis
      this.step2Vec.set(
        s.axis2X * s.step2Texels * invHalfW,
        s.axis2Y * s.step2Texels * invHalfH,
      );
      this.renderer.setRenderTarget(this.blurRT_B);
      this.renderer.render(this.blurSceneB, this.orthoCam);
    }

    // Pass 3: Full-res composite + ACESFilmic tone mapping + sRGB output to screen
    this.grainClockSec = (this.grainClockSec + Math.min(0.05, Math.max(0.001, input.dt))) % 600;
    const cu = this.compositeMat.uniforms;
    cu.uTurnAmt.value = s.turnMag;
    cu.uJumpAmt.value = s.jumpBlur;
    cu.uSpeedAmt.value = s.speedBlur;
    cu.uRecoilAmt.value = s.recoilPulse;
    cu.uAspect.value = input.aspect > 0.01 ? input.aspect : this.fullW / this.fullH;
    cu.uBlurActive.value = passesActive ? 1.0 : 0.0;
    cu.uTime.value = this.grainClockSec;
    cu.uCriticalAmt.value = THREE.MathUtils.clamp(input.criticalPulse01 ?? 0, 0, 1);

    this.renderer.setRenderTarget(null);
    this.renderer.render(this.compositeScene, this.orthoCam);

    // Update zero-GC debug snapshot
    const d = this.debugSnap;
    d.turnX = s.turnX;
    d.turnY = s.turnY;
    d.turnMag = s.turnMag;
    d.jumpBlur = s.jumpBlur;
    d.speedBlur = s.speedBlur;
    d.recoilPulse = s.recoilPulse;
    d.adsScale = s.adsScale;
    d.totalBlur = s.totalBlur;
    d.passesActive = passesActive;
    d.halfWidth = this.halfW;
    d.halfHeight = this.halfH;
  }

  public getDebugState(): DemoPostBlurDebugState {
    return this.debugSnap;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.sceneRT.dispose();
    this.blurRT_A.dispose();
    this.blurRT_B.dispose();
    this.blurMatA.dispose();
    this.blurMatB.dispose();
    this.compositeMat.dispose();
    this.quadGeo.dispose();
  }
}
