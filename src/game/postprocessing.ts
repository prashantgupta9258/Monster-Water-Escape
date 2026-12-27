import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { LevelTheme } from './types';

/**
 * Combined Cinematic Color Grading + ACES Filmic Tone Mapping + sRGB Output Shader.
 * Merges color grading, vignette, underwater/danger edge feedback, ACES filmic curve,
 * and linear->sRGB encoding into ONE full-screen pass (saving an entire OutputPass).
 */
const CinematicColorGradingOutputShader = {
  uniforms: {
    tDiffuse: { value: null },
    uShadowTint: { value: new THREE.Vector3(0.95, 1.0, 1.05) },
    uHighlightTint: { value: new THREE.Vector3(1.06, 1.0, 0.94) },
    uContrast: { value: 1.08 },
    uSaturation: { value: 1.12 },
    uExposure: { value: 1.12 },
    uVignetteStrength: { value: 0.34 },
    uVignetteColor: { value: new THREE.Vector3(0.03, 0.04, 0.08) },
    uChromaticShift: { value: 0.0007 },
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
    uniform float uExposure;
    uniform float uVignetteStrength;
    uniform vec3 uVignetteColor;
    uniform float uChromaticShift;
    uniform float uUnderwaterMix;
    uniform float uDangerMix;

    varying vec2 vUv;

    // Fast Stephen Hill / Narkowicz ACES Filmic approximation in linear HDR space
    vec3 acesFilmic(vec3 x) {
      x *= 0.6 * uExposure;
      const float a = 2.51;
      const float b = 0.03;
      const float c = 2.43;
      const float d = 0.59;
      const float e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }

    vec3 linearToSRGB(vec3 c) {
      return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);

      vec4 baseSample = texture2D(tDiffuse, vUv);
      vec3 col = baseSample.rgb;

      // Skip extra RGB texture taps during calm gameplay for maximum GPU fill-rate
      if (uChromaticShift > 0.0012) {
        vec2 caOffset = centered * uChromaticShift * (0.4 + dist * 1.8);
        col.r = texture2D(tDiffuse, vUv - caOffset).r;
        col.b = texture2D(tDiffuse, vUv + caOffset).b;
      }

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

      // ACES Filmic tone map + sRGB output
      col = linearToSRGB(acesFilmic(col));

      // Danger red edge pulse when caught
      if (uDangerMix > 0.001) {
        float edgeDanger = smoothstep(0.28, 0.78, dist) * uDangerMix;
        col = mix(col, vec3(0.92, 0.14, 0.16), edgeDanger * 0.52);
      }

      // Soft cinematic vignette in display space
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
  private readonly renderTarget: THREE.WebGLRenderTarget;
  private readonly bloomScale: number;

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

    // samples: 0 eliminates costly HalfFloat MSAA resolve on tile GPUs for 150+ FPS
    this.renderTarget = new THREE.WebGLRenderTarget(rtW, rtH, {
      type: THREE.HalfFloatType,
      samples: 0,
    });

    this.composer = new EffectComposer(renderer, this.renderTarget);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);

    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    // Keep bloom pyramid at reduced resolution (massive GPU fill-rate savings)
    this.bloomScale = lowPowerGpu ? 0.25 : 0.42;
    const bloomW = Math.max(64, Math.round(rtW * this.bloomScale));
    const bloomH = Math.max(64, Math.round(rtH * this.bloomScale));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(bloomW, bloomH),
      lowPowerGpu ? 0.36 : 0.46, // strength
      0.52, // radius
      0.95, // threshold
    );
    this.bloomPass.setSize(bloomW, bloomH);
    this.composer.addPass(this.bloomPass);

    // Single combined Color Grading + ACES Filmic + sRGB pass (replaces separate OutputPass)
    this.gradingPass = new ShaderPass(CinematicColorGradingOutputShader);
    this.gradingPass.uniforms.uExposure.value = renderer.toneMappingExposure || 1.12;
    this.composer.addPass(this.gradingPass);
  }

  public setLevelTheme(levelId: number, theme: LevelTheme): void {
    const u = this.gradingPass.uniforms;
    if (levelId === 1) {
      u.uShadowTint.value.set(0.92, 0.98, 1.08);
      u.uHighlightTint.value.set(1.08, 1.0, 0.9);
      u.uContrast.value = 1.07;
      u.uSaturation.value = 1.12;
      u.uVignetteColor.value.set(0.05, 0.04, 0.07);
      this.bloomPass.strength = 0.42;
    } else if (levelId === 2) {
      u.uShadowTint.value.set(0.86, 0.94, 1.16);
      u.uHighlightTint.value.set(0.95, 1.03, 1.1);
      u.uContrast.value = 1.11;
      u.uSaturation.value = 1.1;
      u.uVignetteColor.value.set(0.02, 0.03, 0.08);
      this.bloomPass.strength = 0.46;
    } else if (levelId === 3) {
      u.uShadowTint.value.set(0.96, 0.9, 0.94);
      u.uHighlightTint.value.set(1.14, 0.96, 0.84);
      u.uContrast.value = 1.13;
      u.uSaturation.value = 1.16;
      u.uVignetteColor.value.set(0.08, 0.02, 0.02);
      this.bloomPass.strength = 0.5;
    } else {
      u.uShadowTint.value.set(0.9, 0.92, 1.14);
      u.uHighlightTint.value.set(1.04, 0.98, 1.12);
      u.uContrast.value = 1.1;
      u.uSaturation.value = 1.18;
      u.uVignetteColor.value.set(0.03, 0.02, 0.08);
      this.bloomPass.strength = 0.48;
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
    const bloomW = Math.max(64, Math.round(width * pixelRatio * this.bloomScale));
    const bloomH = Math.max(64, Math.round(height * pixelRatio * this.bloomScale));
    this.bloomPass.setSize(bloomW, bloomH);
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
