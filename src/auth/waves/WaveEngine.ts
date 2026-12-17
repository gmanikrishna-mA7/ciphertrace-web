/**
 * Three.js WebGL particle-wave rendering engine (Sections 9–11, 19–21).
 *
 * - Completely decoupled from authentication secrets or form state
 * - Analytical GPU-driven shaders (no per-frame CPU particle iteration)
 * - Damped pointer interaction with smooth recovery
 * - Hardware-aware adaptive quality scaling via measured frame times
 * - Clean disposal, visibility-change suspension, and WebGL context loss handling
 */

import * as THREE from 'three';
import {
  AdaptiveQualityManager,
  type PerformanceSnapshot,
  type QualityTier,
} from './qualityManager';
import {
  createBokehDustGeometry,
  createFilamentLinesGeometry,
  createMetallicShardsInstancedGeometry,
  createWaveRibbonPointsGeometry,
} from './waveGeometry';

import waveField from './shaders/waveField.glsl?raw';
import wavePointsVert from './shaders/wavePoints.vert.glsl?raw';
import wavePointsFrag from './shaders/wavePoints.frag.glsl?raw';
import filamentVert from './shaders/filament.vert.glsl?raw';
import filamentFrag from './shaders/filament.frag.glsl?raw';
import bokehVert from './shaders/bokeh.vert.glsl?raw';
import bokehFrag from './shaders/bokeh.frag.glsl?raw';
import shardsVert from './shaders/shards.vert.glsl?raw';
import shardsFrag from './shaders/shards.frag.glsl?raw';

export interface WaveEngineCallbacks {
  onContextLost?: () => void;
  onContextRestored?: () => void;
  onQualityChange?: (snapshot: PerformanceSnapshot) => void;
}

export class WaveEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly qualityManager: AdaptiveQualityManager;
  private readonly callbacks: WaveEngineCallbacks;

  private readonly primaryPointsGeo: THREE.BufferGeometry;
  private readonly secondaryPointsGeo: THREE.BufferGeometry;
  private readonly filamentsGeo: THREE.BufferGeometry;
  private readonly bokehGeo: THREE.BufferGeometry;
  private readonly shardsGeo: THREE.InstancedBufferGeometry;

  private readonly primaryPointsMat: THREE.ShaderMaterial;
  private readonly secondaryPointsMat: THREE.ShaderMaterial;
  private readonly filamentsMat: THREE.ShaderMaterial;
  private readonly bokehMat: THREE.ShaderMaterial;
  private readonly shardsMat: THREE.ShaderMaterial;

  private readonly filamentsLine: THREE.LineSegments;
  private readonly shardsMesh: THREE.Mesh;

  private readonly primaryTotalCount: number;
  private readonly secondaryTotalCount: number;
  private readonly bokehTotalCount: number;
  private readonly shardsTotalCount = 140;

  private pointerTarget = new THREE.Vector2(0, 0);
  private pointerCurrent = new THREE.Vector2(0, 0);
  private pointerStrengthTarget = 0;
  private pointerStrengthCurrent = 0;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsedSeconds = 0;
  private paused = false;
  private pageHidden = document.hidden;
  private disposed = false;
  private frameCounter = 0;

  constructor(canvas: HTMLCanvasElement, callbacks: WaveEngineCallbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    this.qualityManager = new AdaptiveQualityManager(width);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: true,
      powerPreference: 'high-performance',
      stencil: false,
      depth: false,
    });
    this.renderer.debug.onShaderError = () => queueMicrotask(() => { if (!this.disposed) this.callbacks.onContextLost?.(); });
    this.renderer.setClearColor(0x000000, 0);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(46, width / Math.max(1, height), 0.1, 50);
    this.camera.position.set(0, 0.15, 6.4);

    // 1. Primary Silk-Contour Particle Wave (380 longitudinal pearls x 110 intact strands = 41,800 points)
    this.primaryPointsGeo = createWaveRibbonPointsGeometry(380, 110, 202601);
    this.primaryTotalCount = this.primaryPointsGeo.getAttribute('position').count;
    this.primaryPointsMat = new THREE.ShaderMaterial({
      vertexShader: waveField + '\n' + wavePointsVert,
      fragmentShader: wavePointsFrag,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uPointSizeScale: { value: 1 },
        uPointer: { value: this.pointerCurrent },
        uPointerStrength: { value: 0 },
        uIsSecondary: { value: 0 },
      },
    });
    this.scene.add(new THREE.Points(this.primaryPointsGeo, this.primaryPointsMat));

    // 2. Counter-Flowing Deep Secondary Teal Wave (240 pearls x 72 strands = 17,280 points)
    this.secondaryPointsGeo = createWaveRibbonPointsGeometry(240, 72, 202602);
    this.secondaryTotalCount = this.secondaryPointsGeo.getAttribute('position').count;
    this.secondaryPointsMat = new THREE.ShaderMaterial({
      vertexShader: waveField + '\n' + wavePointsVert,
      fragmentShader: wavePointsFrag,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uPointSizeScale: { value: 1 },
        uPointer: { value: this.pointerCurrent },
        uPointerStrength: { value: 0 },
        uIsSecondary: { value: 1 },
      },
    });
    this.scene.add(new THREE.Points(this.secondaryPointsGeo, this.secondaryPointsMat));

    // 3. Delicate Woven Structural Filaments (36 longitudinal ribs)
    this.filamentsGeo = createFilamentLinesGeometry(36, 120);
    this.filamentsMat = new THREE.ShaderMaterial({
      vertexShader: waveField + '\n' + filamentVert,
      fragmentShader: filamentFrag,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPointer: { value: this.pointerCurrent },
        uPointerStrength: { value: 0 },
      },
    });
    this.filamentsLine = new THREE.LineSegments(this.filamentsGeo, this.filamentsMat);
    this.scene.add(this.filamentsLine);

    // 4. Volumetric Atmospheric Bokeh Dust (520 particles)
    this.bokehGeo = createBokehDustGeometry(520, 202603);
    this.bokehTotalCount = this.bokehGeo.getAttribute('position').count;
    this.bokehMat = new THREE.ShaderMaterial({
      vertexShader: bokehVert,
      fragmentShader: bokehFrag,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uPointSizeScale: { value: 1 },
        uPointer: { value: this.pointerCurrent },
      },
    });
    this.scene.add(new THREE.Points(this.bokehGeo, this.bokehMat));

    // 5. Faceted Metallic Micro-Shards (InstancedMesh)
    this.shardsGeo = createMetallicShardsInstancedGeometry(this.shardsTotalCount, 202604);
    this.shardsMat = new THREE.ShaderMaterial({
      vertexShader: shardsVert,
      fragmentShader: shardsFrag,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPointer: { value: this.pointerCurrent },
      },
    });
    this.shardsMesh = new THREE.Mesh(this.shardsGeo, this.shardsMat);
    this.shardsMesh.frustumCulled = false;
    this.scene.add(this.shardsMesh);

    this.applyQualityProfile();
    this.resize(width, height);
    this.bindEvents();
  }

  private bindEvents(): void {
    this.canvas.addEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('pointermove', this.handlePointerMove, { passive: true });
    window.addEventListener('pointerleave', this.handlePointerLeave, { passive: true });
  }

  private unbindEvents(): void {
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerleave', this.handlePointerLeave);
  }

  private handleContextLost = (event: Event): void => {
    event.preventDefault();
    this.stopLoop();
    this.callbacks.onContextLost?.();
  };

  private handleContextRestored = (): void => {
    this.callbacks.onContextRestored?.();
    if (!this.paused && !this.pageHidden) {
      this.start();
    }
  };

  private handleVisibilityChange = (): void => {
    this.pageHidden = document.hidden;
    if (this.pageHidden) {
      this.stopLoop();
    } else if (!this.paused && !this.disposed) {
      this.lastTimestamp = performance.now();
      this.startLoop();
    }
  };

  private handlePointerMove = (event: PointerEvent): void => {
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    const nx = (event.clientX / w) * 2 - 1;
    const ny = -((event.clientY / h) * 2 - 1);
    this.pointerTarget.set(nx, ny);
    this.pointerStrengthTarget = 1.0;
  };

  private handlePointerLeave = (): void => {
    this.pointerStrengthTarget = 0.0;
  };

  private applyQualityProfile(): QualityTier {
    const profile = this.qualityManager.getProfile();
    const dpr = Math.min(window.devicePixelRatio || 1, profile.maxDpr);
    this.renderer.setPixelRatio(dpr);

    this.primaryPointsMat.uniforms.uPixelRatio!.value = dpr;
    this.primaryPointsMat.uniforms.uPointSizeScale!.value = profile.pointSizeScale;
    this.secondaryPointsMat.uniforms.uPixelRatio!.value = dpr;
    this.secondaryPointsMat.uniforms.uPointSizeScale!.value = profile.pointSizeScale;
    this.bokehMat.uniforms.uPixelRatio!.value = dpr;
    this.bokehMat.uniforms.uPointSizeScale!.value = profile.pointSizeScale;

    this.primaryPointsGeo.setDrawRange(
      0,
      Math.floor(this.primaryTotalCount * profile.primaryPointRatio)
    );
    this.secondaryPointsGeo.setDrawRange(
      0,
      Math.floor(this.secondaryTotalCount * profile.secondaryPointRatio)
    );
    this.bokehGeo.setDrawRange(0, Math.floor(this.bokehTotalCount * profile.bokehRatio));
    this.shardsGeo.instanceCount = Math.floor(
      this.shardsTotalCount * profile.shardCountRatio
    );
    this.filamentsLine.visible = profile.enableFilaments;

    return profile.tier;
  }

  resize(width: number, height: number): void {
    if (this.disposed) return;
    const safeWidth = Math.max(1, width);
    const safeHeight = Math.max(1, height);
    const aspect = safeWidth / safeHeight;
    this.camera.aspect = aspect;

    // Frame camera gracefully on portrait/mobile vs wide desktop
    if (aspect < 0.85) {
      this.camera.fov = 56;
      this.camera.position.set(0.2, 0.35, 8.2);
    } else if (aspect < 1.25) {
      this.camera.fov = 50;
      this.camera.position.set(0.1, 0.25, 7.2);
    } else {
      this.camera.fov = 46;
      this.camera.position.set(0, 0.15, 6.4);
    }
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(safeWidth, safeHeight, false);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.stopLoop();
      this.renderSingleFrame();
    } else if (!this.pageHidden && !this.disposed) {
      this.lastTimestamp = performance.now();
      this.startLoop();
    }
  }

  renderSingleFrame(): void {
    if (this.disposed) return;
    this.syncUniforms();
    this.renderer.render(this.scene, this.camera);
  }

  start(): void {
    if (this.disposed || this.pageHidden) return;
    if (this.paused) {
      this.renderSingleFrame();
      return;
    }
    this.lastTimestamp = performance.now();
    this.startLoop();
  }

  getPerformanceSnapshot(): PerformanceSnapshot {
    return this.qualityManager.getSnapshot();
  }

  private startLoop(): void {
    if (this.rafId !== null) return;
    const tick = (now: number) => {
      if (this.disposed || this.paused || this.pageHidden) {
        this.rafId = null;
        return;
      }

      const rawDeltaMs = now - this.lastTimestamp;
      this.lastTimestamp = now;
      const clampedDeltaSec = Math.min(rawDeltaMs / 1000, 0.05);
      this.elapsedSeconds += clampedDeltaSec;

      // Smooth damped pointer interpolation
      const damp = 1 - Math.exp(-5.5 * clampedDeltaSec);
      this.pointerCurrent.lerp(this.pointerTarget, damp);
      this.pointerStrengthCurrent +=
        (this.pointerStrengthTarget - this.pointerStrengthCurrent) * damp;

      // Subtle breathing camera drift so the scene remains gently alive
      this.camera.position.x =
        Math.sin(this.elapsedSeconds * 0.14) * 0.12 + this.pointerCurrent.x * 0.12;
      this.camera.position.y =
        0.15 + Math.cos(this.elapsedSeconds * 0.11) * 0.08 + this.pointerCurrent.y * 0.08;
      this.camera.lookAt(0, -0.15, -1.5);

      const newTier = this.qualityManager.recordFrame(rawDeltaMs);
      if (newTier !== null) {
        this.applyQualityProfile();
        this.resize(this.canvas.clientWidth || window.innerWidth, this.canvas.clientHeight || window.innerHeight);
        this.callbacks.onQualityChange?.(this.qualityManager.getSnapshot());
      } else if (this.frameCounter % 120 === 0) {
        this.callbacks.onQualityChange?.(this.qualityManager.getSnapshot());
      }
      this.frameCounter += 1;

      this.syncUniforms();
      this.renderer.render(this.scene, this.camera);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private syncUniforms(): void {
    const t = this.elapsedSeconds;
    this.primaryPointsMat.uniforms.uTime!.value = t;
    this.primaryPointsMat.uniforms.uPointerStrength!.value = this.pointerStrengthCurrent;

    this.secondaryPointsMat.uniforms.uTime!.value = t;
    this.secondaryPointsMat.uniforms.uPointerStrength!.value = this.pointerStrengthCurrent;

    this.filamentsMat.uniforms.uTime!.value = t;
    this.filamentsMat.uniforms.uPointerStrength!.value = this.pointerStrengthCurrent;

    this.bokehMat.uniforms.uTime!.value = t;
    this.shardsMat.uniforms.uTime!.value = t;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopLoop();
    this.unbindEvents();

    this.primaryPointsGeo.dispose();
    this.secondaryPointsGeo.dispose();
    this.filamentsGeo.dispose();
    this.bokehGeo.dispose();
    this.shardsGeo.dispose();

    this.primaryPointsMat.dispose();
    this.secondaryPointsMat.dispose();
    this.filamentsMat.dispose();
    this.bokehMat.dispose();
    this.shardsMat.dispose();

    this.renderer.dispose();
  }
}
