/**
 * Hardware-aware adaptive quality controller (Section 19).
 *
 * Uses measured frame times (sliding window) rather than GPU sniffing alone so the
 * scene scales smoothly across discrete GPUs (RTX 5050), integrated GPUs (Radeon 780M),
 * and mobile devices without per-frame buffer reallocations.
 */

export type QualityTier = 'high' | 'medium' | 'low';

export interface QualityProfile {
  tier: QualityTier;
  maxDpr: number;
  primaryPointRatio: number;
  secondaryPointRatio: number;
  bokehRatio: number;
  shardCountRatio: number;
  enableFilaments: boolean;
  pointSizeScale: number;
}

export const QUALITY_PROFILES: Record<QualityTier, QualityProfile> = {
  high: {
    tier: 'high',
    maxDpr: 2.0,
    primaryPointRatio: 1.0,
    secondaryPointRatio: 1.0,
    bokehRatio: 1.0,
    shardCountRatio: 1.0,
    enableFilaments: true,
    pointSizeScale: 1.0,
  },
  medium: {
    tier: 'medium',
    maxDpr: 1.5,
    primaryPointRatio: 0.68,
    secondaryPointRatio: 0.65,
    bokehRatio: 0.7,
    shardCountRatio: 0.6,
    enableFilaments: true,
    pointSizeScale: 1.08,
  },
  low: {
    tier: 'low',
    maxDpr: 1.0,
    primaryPointRatio: 0.38,
    secondaryPointRatio: 0.35,
    bokehRatio: 0.45,
    shardCountRatio: 0.35,
    enableFilaments: false,
    pointSizeScale: 1.18,
  },
};

export interface PerformanceSnapshot {
  tier: QualityTier;
  avgFrameMs: number;
  p95FrameMs: number;
  fpsEstimate: number;
}

export class AdaptiveQualityManager {
  private tier: QualityTier;
  private readonly samples: number[] = [];
  private readonly maxSamples = 60;
  private cooldownFrames = 0;

  constructor(initialViewportWidth: number) {
    const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency ?? 4 : 4;
    if (initialViewportWidth < 768 || cores <= 2) {
      this.tier = 'low';
    } else if (initialViewportWidth < 1100 || cores <= 4) {
      this.tier = 'medium';
    } else {
      this.tier = 'high';
    }
  }

  getProfile(): QualityProfile {
    return QUALITY_PROFILES[this.tier];
  }

  recordFrame(deltaMs: number): QualityTier | null {
    // Ignore tab-switch or debugger spikes
    if (deltaMs <= 0 || deltaMs > 180) {
      return null;
    }

    this.samples.push(deltaMs);
    if (this.samples.length > this.maxSamples) {
      this.samples.shift();
    }

    if (this.cooldownFrames > 0) {
      this.cooldownFrames -= 1;
      return null;
    }

    if (this.samples.length < 36) {
      return null;
    }

    const avg = this.getAverageFrameMs();
    // Step down if frame times exceed ~28ms (~35 FPS)
    if (avg > 28 && this.tier !== 'low') {
      this.tier = this.tier === 'high' ? 'medium' : 'low';
      this.samples.length = 0;
      this.cooldownFrames = 90;
      return this.tier;
    }

    // Step up gently only if consistently ultra-fast (< 10ms) and desktop width
    if (
      avg < 10.5 &&
      this.tier !== 'high' &&
      typeof window !== 'undefined' &&
      window.innerWidth >= 1024
    ) {
      this.tier = this.tier === 'low' ? 'medium' : 'high';
      this.samples.length = 0;
      this.cooldownFrames = 180;
      return this.tier;
    }

    return null;
  }

  getAverageFrameMs(): number {
    if (this.samples.length === 0) return 16.67;
    let sum = 0;
    for (let i = 0; i < this.samples.length; i += 1) {
      sum += this.samples[i]!;
    }
    return sum / this.samples.length;
  }

  getSnapshot(): PerformanceSnapshot {
    const avg = this.getAverageFrameMs();
    const sorted = [...this.samples].sort((a, b) => a - b);
    const p95 =
      sorted.length > 0
        ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]!
        : avg;
    return {
      tier: this.tier,
      avgFrameMs: Number(avg.toFixed(2)),
      p95FrameMs: Number(p95.toFixed(2)),
      fpsEstimate: avg > 0 ? Math.round(1000 / avg) : 60,
    };
  }
}
