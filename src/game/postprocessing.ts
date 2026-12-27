import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { LevelTheme } from './types';

/**
 * Cinematic Color Grading & Atmospheric Vignette GLSL Shader
 * Performs Lift-Gamma-Gain shadow/highlight tinting, S-curve filmic contrast,
 * saturation tuning, and subtle underwater/damage edge feedback in linear HDR space.
 */
const CinematicColorGradingShader = {
  uniforms: {
    tDiffuse: { value: null },
    uShadowTint: { value: new THREE.Vector3(0.95, 1.0, 1.05) },
    uHighlightTint: { value: new THREE.Vector3(1.06, 1.0, 0.94) },
    uContrast: { value: 1.08 },
    uSaturation: { value: 1.12 },
    uVignetteStrength: { value: 0.34 },
    uVignetteColor: { value: new THREE.Vector3(0.03, 0.04, 0.08) },
    uChromaticShift: { value: 0.0008 },
    uUnderwaterMix: { value: 0.0 },
    uDangerMix: { value: 0.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec3 uShadowTint;
    uniform vec3 uHighlightTint;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uVignetteStrength;
    uniform vec3 uVignetteColor;
    uniform float uChromaticShift;
    uniform float uUnderwaterMix;
    uniform float uDangerMix;

    varying vec2 vUv;

    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);

      // Subtle lens chromatic fringe at screen corners (intensified on impacts)
      vec2 caOffset = centered * uChromaticShift * (0.4 + dist * 1.8);
      vec4 baseSample = texture2D(tDiffuse, vUv);
      float r = texture2D(tDiffuse, vUv - caOffset).r;
      float g = baseSample.g;
      float b = texture2D(tDiffuse, vUv + caOffset).b;
      vec3 col = vec3(r, g, b);

      // Luminance-weighted shadow/highlight split toning
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float shadowW = 1.0 - smoothstep(0.0, 0.48, lum);
      float highW = smoothstep(0.38, 1.15, lum);
      col *= mix(vec3(1.0), uShadowTint, shadowW * 0.55);
      col *= mix(vec3(1.0), uHighlightTint, highW * 0.48);

      // Gentle saturation & filmic contrast curve
      vec3 gray = vec3(dot(col, vec3(0.2126, 0.7152, 0.0722)));
      col = mix(gray, col, uSaturation);
      col = max(vec3(0.0), (col - 0.18) * uContrast + 0.18);

      // Underwater cool cyan-emerald grading when wading
      if (uUnderwaterMix > 0.001) {
        vec3 waterGrade = col * vec3(0.76, 1.04, 1.14);
        col = mix(col, waterGrade, uUnderwaterMix * 0.65);
      }

      // Danger red edge pulse when caught
      if (uDangerMix > 0.001) {
        float edgeDanger = smoothstep(0.28, 0.78, dist) * uDangerMix;
        col = mix(col, vec3(0.95, 0.12, 0.14), edgeDanger * 0.52);
      }

      // Soft cinematic vignette
      float vig = smoothstep(0.42, 0.96, dist * 1.15);
      col = mix(col, uVignetteColor, vig * uVignetteStrength);

      gl_FragColor = vec4(col, baseSample.a);
    }
  `,
};

export class WorldPostProcessing {
  private readonly composer: EffectComposer;
  private readonly renderPass: RenderPass;
  public readonly bloomPass: UnrealBloomPass;
  private readonly gradingPass: ShaderPass;
  private readonly outputPass: OutputPass;
  private readonly renderTarget: THREE.WebGLRenderTarget;

  private underwaterLerp = 0;
  private dangerLerp = 0;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    width: number,
    height: number,
    pixelRatio: number,
    lowPowerGpu: boolean,
  ) {
    const rtW = Math.max(1, Math.round(width * pixelRatio));
    const rtH = Math.max(1, Math.round(height * pixelRatio));

    this.renderTarget = new THREE.WebGLRenderTarget(rtW, rtH, {
      type: THREE.HalfFloatType,
      samples: lowPowerGpu ? 0 : 4,
    });

    this.composer = new EffectComposer(renderer, this.renderTarget);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);

    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    // Emissive Bloom: only HDR emissive values > threshold (0.94) glow smoothly
    const bloomScale = lowPowerGpu ? 0.5 : 1.0;
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, width * bloomScale), Math.max(1, height * bloomScale)),
      lowPowerGpu ? 0.38 : 0.48, // strength
      0.54, // radius
      0.94, // threshold
    );
    this.composer.addPass(this.bloomPass);

    // Cinematic Color Grading Pass
    this.gradingPass = new ShaderPass(CinematicColorGradingShader);
    this.composer.addPass(this.gradingPass);

    // Final ACES Filmic Tone Mapping + sRGB Output Pass
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  public setLevelTheme(levelId: number, theme: LevelTheme): void {
    const u = this.gradingPass.uniforms;
    if (levelId === 1) {
      // Warm golden-hour dusk amber highlights + deep cool twilight shadows
      u.uShadowTint.value.set(0.92, 0.98, 1.08);
      u.uHighlightTint.value.set(1.08, 1.0, 0.9);
      u.uContrast.value = 1.07;
      u.uSaturation.value = 1.12;
      u.uVignetteColor.value.set(0.05, 0.04, 0.07);
      this.bloomPass.strength = 0.44;
    } else if (levelId === 2) {
      // Moonlit cobalt shadows + icy silver-cyan highlights
      u.uShadowTint.value.set(0.86, 0.94, 1.16);
      u.uHighlightTint.value.set(0.95, 1.03, 1.1);
      u.uContrast.value = 1.11;
      u.uSaturation.value = 1.1;
      u.uVignetteColor.value.set(0.02, 0.03, 0.08);
      this.bloomPass.strength = 0.5;
    } else if (levelId === 3) {
      // Volcanic ember highlights + smoky obsidian shadows
      u.uShadowTint.value.set(0.96, 0.9, 0.94);
      u.uHighlightTint.value.set(1.14, 0.96, 0.84);
      u.uContrast.value = 1.13;
      u.uSaturation.value = 1.16;
      u.uVignetteColor.value.set(0.08, 0.02, 0.02);
      this.bloomPass.strength = 0.54;
    } else {
      // Astral bioluminescent violet-teal grading
      u.uShadowTint.value.set(0.9, 0.92, 1.14);
      u.uHighlightTint.value.set(1.04, 0.98, 1.12);
      u.uContrast.value = 1.1;
      u.uSaturation.value = 1.18;
      u.uVignetteColor.value.set(0.03, 0.02, 0.08);
      this.bloomPass.strength = 0.52;
    }
    void theme;
  }

  public updateEffects(
    dt: number,
    opts: { inWater: boolean; playerCaught: boolean; shakeIntensity: number },
  ): void {
    const rate = 1 - Math.exp(-8 * dt);
    this.underwaterLerp = THREE.MathUtils.lerp(
      this.underwaterLerp,
      opts.inWater ? 1.0 : 0.0,
      rate,
    );
    this.dangerLerp = THREE.MathUtils.lerp(
      this.dangerLerp,
      opts.playerCaught ? 1.0 : 0.0,
      rate,
    );

    const u = this.gradingPass.uniforms;
    u.uUnderwaterMix.value = this.underwaterLerp;
    u.uDangerMix.value = this.dangerLerp;
    u.uChromaticShift.value = 0.0007 + opts.shakeIntensity * 0.0065;
  }

  public setSize(width: number, height: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.bloomPass.resolution.set(width, height);
  }

  public render(): void {
    this.composer.render();
  }

  public dispose(): void {
    this.bloomPass.dispose();
    this.renderTarget.dispose();
    this.composer.dispose();
  }
}
