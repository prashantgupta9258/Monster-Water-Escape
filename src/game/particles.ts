import * as THREE from 'three';
import { LevelTheme } from './types';

const MAX_BURST_PARTICLES = 360;

/**
 * Dual-layer Particle System:
 * 1) GPU-animated ambient level motes / fireflies / volcanic embers drifting over the basin
 * 2) Zero-GC ring-buffered dynamic burst emitter for water splashes, double-jump air rings,
 *    checkpoint fountains, stone landing puffs, and portal victory bursts.
 */
export class GameParticleSystem {
  public readonly group = new THREE.Group();

  private readonly ambientUniforms: {
    uTime: { value: number };
    uPixelRatio: { value: number };
    uOpacity: { value: number };
  };
  private readonly burstUniforms: {
    uPixelRatio: { value: number };
    uSprite: { value: THREE.Texture };
  };

  private readonly positions = new Float32Array(MAX_BURST_PARTICLES * 3);
  private readonly velocities = new Float32Array(MAX_BURST_PARTICLES * 3);
  private readonly colors = new Float32Array(MAX_BURST_PARTICLES * 3);
  private readonly ages = new Float32Array(MAX_BURST_PARTICLES);
  private readonly lifetimes = new Float32Array(MAX_BURST_PARTICLES);
  private readonly sizes = new Float32Array(MAX_BURST_PARTICLES);
  private readonly gravities = new Float32Array(MAX_BURST_PARTICLES);
  private readonly alphas = new Float32Array(MAX_BURST_PARTICLES);

  private readonly posAttr: THREE.BufferAttribute;
  private readonly colAttr: THREE.BufferAttribute;
  private readonly sizeAttr: THREE.BufferAttribute;
  private readonly alphaAttr: THREE.BufferAttribute;

  private cursor = 0;
  private activeCount = 0;
  private readonly tmpColor = new THREE.Color();
  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor(
    glowSprite: THREE.CanvasTexture,
    theme: LevelTheme,
    levelId: number,
    lowPowerGpu: boolean,
  ) {
    // 1. GPU-animated ambient floating fireflies / embers / arcane spores
    const ambientCount = lowPowerGpu ? 160 : 320;
    const ambPos = new Float32Array(ambientCount * 3);
    const ambPhase = new Float32Array(ambientCount);
    const ambSpeed = new Float32Array(ambientCount);
    const ambSize = new Float32Array(ambientCount);
    const ambColor = new Float32Array(ambientCount * 3);

    const cPrimary = new THREE.Color(theme.lanternColor);
    const cSecondary = new THREE.Color(theme.wakeColor);
    const cMist = new THREE.Color(theme.mistColor);

    let seed = 1337 + levelId * 97;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < ambientCount; i++) {
      ambPos[i * 3] = (rand() - 0.5) * 280;
      ambPos[i * 3 + 1] = 0.7 + rand() * 24.0;
      ambPos[i * 3 + 2] = (rand() - 0.5) * 280;

      ambPhase[i] = rand() * Math.PI * 2;
      ambSpeed[i] = 0.35 + rand() * 0.95;
      ambSize[i] = (levelId === 3 ? 4.2 : 3.4) + rand() * 4.2;

      const mixPick = rand();
      if (mixPick < 0.45) {
        this.tmpColor.copy(cPrimary);
      } else if (mixPick < 0.78) {
        this.tmpColor.copy(cSecondary);
      } else {
        this.tmpColor.copy(cMist);
      }
      // Subtle HDR luminance so bright fireflies/embers catch bloom softly
      const hdrBoost = levelId === 3 || levelId === 4 ? 1.45 : 1.18;
      ambColor[i * 3] = this.tmpColor.r * hdrBoost;
      ambColor[i * 3 + 1] = this.tmpColor.g * hdrBoost;
      ambColor[i * 3 + 2] = this.tmpColor.b * hdrBoost;
    }

    const ambGeo = new THREE.BufferGeometry();
    ambGeo.setAttribute('position', new THREE.BufferAttribute(ambPos, 3));
    ambGeo.setAttribute('aPhase', new THREE.BufferAttribute(ambPhase, 1));
    ambGeo.setAttribute('aSpeed', new THREE.BufferAttribute(ambSpeed, 1));
    ambGeo.setAttribute('aSize', new THREE.BufferAttribute(ambSize, 1));
    ambGeo.setAttribute('aColor', new THREE.BufferAttribute(ambColor, 3));

    this.ambientUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1 },
      uOpacity: { value: 0.72 },
    };

    const ambMat = new THREE.ShaderMaterial({
      uniforms: {
        ...this.ambientUniforms,
        uSprite: { value: glowSprite },
      },
      vertexShader: `
        attribute float aPhase;
        attribute float aSpeed;
        attribute float aSize;
        attribute vec3 aColor;

        uniform float uTime;
        uniform float uPixelRatio;

        varying vec3 vColor;
        varying float vPulse;

        void main() {
          vec3 p = position;
          float t = uTime * aSpeed + aPhase;
          p.x += sin(t * 0.7) * 2.4;
          p.y += sin(t * 1.15) * 1.1 + mod(uTime * aSpeed * 0.35, 6.0) * 0.25;
          p.z += cos(t * 0.65) * 2.4;

          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          float dist = max(1.0, -mvPosition.z);
          gl_PointSize = clamp(aSize * uPixelRatio * (52.0 / dist), 2.0, 28.0);
          gl_Position = projectionMatrix * mvPosition;

          vColor = aColor;
          vPulse = 0.45 + 0.55 * sin(t * 2.3);
        }
      `,
      fragmentShader: `
        uniform sampler2D uSprite;
        uniform float uOpacity;

        varying vec3 vColor;
        varying float vPulse;

        void main() {
          vec4 sprite = texture2D(uSprite, gl_PointCoord);
          float alpha = sprite.a * vPulse * uOpacity;
          if (alpha < 0.02) discard;
          gl_FragColor = vec4(vColor * sprite.rgb, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const ambientPoints = new THREE.Points(ambGeo, ambMat);
    ambientPoints.frustumCulled = false;
    this.group.add(ambientPoints);
    this.disposables.push(ambGeo, ambMat);

    // 2. Dynamic zero-GC burst particle pool
    for (let i = 0; i < MAX_BURST_PARTICLES; i++) {
      this.ages[i] = 99;
      this.lifetimes[i] = 1;
      this.alphas[i] = 0;
    }

    const burstGeo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.colAttr = new THREE.BufferAttribute(this.colors, 3);
    this.sizeAttr = new THREE.BufferAttribute(this.sizes, 1);
    this.alphaAttr = new THREE.BufferAttribute(this.alphas, 1);

    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.colAttr.setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr.setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr.setUsage(THREE.DynamicDrawUsage);

    burstGeo.setAttribute('position', this.posAttr);
    burstGeo.setAttribute('aColor', this.colAttr);
    burstGeo.setAttribute('aSize', this.sizeAttr);
    burstGeo.setAttribute('aAlpha', this.alphaAttr);

    this.burstUniforms = {
      uPixelRatio: { value: this.ambientUniforms.uPixelRatio.value },
      uSprite: { value: glowSprite },
    };

    const burstMat = new THREE.ShaderMaterial({
      uniforms: this.burstUniforms,
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;

        uniform float uPixelRatio;

        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          float dist = max(1.0, -mvPosition.z);
          gl_PointSize = aAlpha > 0.01 ? clamp(aSize * uPixelRatio * (56.0 / dist), 2.0, 42.0) : 0.0;
          gl_Position = projectionMatrix * mvPosition;
          vColor = aColor;
          vAlpha = aAlpha;
        }
      `,
      fragmentShader: `
        uniform sampler2D uSprite;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          if (vAlpha <= 0.01) discard;
          vec4 tex = texture2D(uSprite, gl_PointCoord);
          float a = tex.a * vAlpha;
          if (a < 0.015) discard;
          gl_FragColor = vec4(vColor * tex.rgb, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const burstPoints = new THREE.Points(burstGeo, burstMat);
    burstPoints.frustumCulled = false;
    this.group.add(burstPoints);
    this.disposables.push(burstGeo, burstMat);
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    r: number,
    g: number,
    b: number,
    size: number,
    lifetime: number,
    gravity: number,
  ): void {
    const idx = this.cursor;
    this.cursor = (this.cursor + 1) % MAX_BURST_PARTICLES;

    const i3 = idx * 3;
    this.positions[i3] = x;
    this.positions[i3 + 1] = y;
    this.positions[i3 + 2] = z;

    this.velocities[i3] = vx;
    this.velocities[i3 + 1] = vy;
    this.velocities[i3 + 2] = vz;

    this.colors[i3] = r;
    this.colors[i3 + 1] = g;
    this.colors[i3 + 2] = b;

    this.sizes[idx] = size;
    this.ages[idx] = 0;
    this.lifetimes[idx] = lifetime;
    this.gravities[idx] = gravity;
    this.alphas[idx] = 1;
    this.activeCount = Math.min(MAX_BURST_PARTICLES, this.activeCount + 1);
  }

  public emitWaterSplash(x: number, y: number, z: number, intensity = 1, colorHex = 0xa5f3fc): void {
    this.tmpColor.setHex(colorHex);
    const count = Math.round(18 + intensity * 16);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (1.5 + Math.random() * 4.2) * Math.max(0.7, intensity);
      const vy = (3.4 + Math.random() * 4.8) * Math.max(0.75, intensity);
      this.spawnParticle(
        x + Math.cos(a) * 0.25,
        y + 0.12,
        z + Math.sin(a) * 0.25,
        Math.cos(a) * spd,
        vy,
        Math.sin(a) * spd,
        this.tmpColor.r * 1.25,
        this.tmpColor.g * 1.25,
        this.tmpColor.b * 1.25,
        3.2 + Math.random() * 2.8,
        0.55 + Math.random() * 0.35,
        15.5,
      );
    }
  }

  public emitDoubleJump(x: number, y: number, z: number): void {
    const count = 22;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.2;
      const spd = 3.2 + Math.random() * 2.2;
      this.spawnParticle(
        x + Math.cos(a) * 0.3,
        y + 0.15,
        z + Math.sin(a) * 0.3,
        Math.cos(a) * spd,
        0.6 + Math.random() * 1.4,
        Math.sin(a) * spd,
        0.48,
        1.35,
        1.65,
        4.2 + Math.random() * 2.0,
        0.42 + Math.random() * 0.2,
        2.5,
      );
    }
  }

  public emitLandingDust(x: number, y: number, z: number, colorHex = 0xe6dbc4): void {
    this.tmpColor.setHex(colorHex);
    const count = 12;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.35;
      const spd = 1.6 + Math.random() * 2.0;
      this.spawnParticle(
        x + Math.cos(a) * 0.2,
        y + 0.08,
        z + Math.sin(a) * 0.2,
        Math.cos(a) * spd,
        0.8 + Math.random() * 1.2,
        Math.sin(a) * spd,
        this.tmpColor.r,
        this.tmpColor.g,
        this.tmpColor.b,
        3.5 + Math.random() * 2.0,
        0.4 + Math.random() * 0.22,
        3.5,
      );
    }
  }

  public emitCheckpointBurst(x: number, y: number, z: number, colorHex: number): void {
    this.tmpColor.setHex(colorHex);
    const count = 34;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 1.4 + Math.random() * 3.8;
      this.spawnParticle(
        x + Math.cos(a) * 0.6,
        y + 0.4 + Math.random() * 1.4,
        z + Math.sin(a) * 0.6,
        Math.cos(a) * spd,
        3.5 + Math.random() * 5.2,
        Math.sin(a) * spd,
        this.tmpColor.r * 1.8,
        this.tmpColor.g * 1.8,
        this.tmpColor.b * 1.8,
        4.6 + Math.random() * 3.0,
        0.85 + Math.random() * 0.45,
        6.5,
      );
    }
  }

  public update(elapsed: number, dt: number): void {
    this.ambientUniforms.uTime.value = elapsed;

    if (this.activeCount <= 0) return;

    let anyAlive = false;
    for (let i = 0; i < MAX_BURST_PARTICLES; i++) {
      const life = this.lifetimes[i];
      if (this.ages[i] >= life) {
        this.alphas[i] = 0;
        continue;
      }

      anyAlive = true;
      this.ages[i] += dt;
      const t = Math.min(1, this.ages[i] / life);

      const i3 = i * 3;
      this.velocities[i3 + 1] -= this.gravities[i] * dt;
      this.positions[i3] += this.velocities[i3] * dt;
      this.positions[i3 + 1] += this.velocities[i3 + 1] * dt;
      this.positions[i3 + 2] += this.velocities[i3 + 2] * dt;

      this.alphas[i] = (1 - t) * (1 - t);
    }

    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
    if (!anyAlive) {
      this.activeCount = 0;
    }
  }

  public setPixelRatio(dpr: number): void {
    this.ambientUniforms.uPixelRatio.value = dpr;
    this.burstUniforms.uPixelRatio.value = dpr;
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
