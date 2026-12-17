/**
 * Procedural multi-geometry generators for the CipherTrace 3D wave environment.
 *
 * All geometry attributes are allocated once in typed arrays and ordered via
 * deterministic low-discrepancy permutation so adaptive quality scaling via
 * `setDrawRange` preserves uniform density across the entire composition.
 */

import * as THREE from 'three';

/** Deterministic PRNG (Mulberry32) so visual composition is coherent across reloads */
function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** In-place deterministic Fisher-Yates shuffle on paired vertex indices */
function buildPermutedIndices(count: number, seed: number): Uint32Array {
  const indices = new Uint32Array(count);
  for (let i = 0; i < count; i += 1) {
    indices[i] = i;
  }
  const rng = createRng(seed);
  for (let i = count - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = indices[i]!;
    indices[i] = indices[j]!;
    indices[j] = tmp;
  }
  return indices;
}

export function createWaveRibbonPointsGeometry(
  uSegments: number,
  vStrands: number,
  seed: number
): THREE.BufferGeometry {
  const total = uSegments * vStrands;
  const positions = new Float32Array(total * 3);
  const uvs = new Float32Array(total * 2);
  const seeds = new Float32Array(total);

  // Permute whole strands (vStrands) rather than individual points so adaptive quality
  // keeps every rendered contour strand 100% intact and silky!
  const strandPerm = buildPermutedIndices(vStrands, seed);
  const rng = createRng(seed + 17);

  for (let ivIdx = 0; ivIdx < vStrands; ivIdx += 1) {
    const originalIv = strandPerm[ivIdx]!;
    const vBase = originalIv / Math.max(1, vStrands - 1);
    const strandSeed = rng();

    for (let iu = 0; iu < uSegments; iu += 1) {
      const targetIdx = ivIdx * uSegments + iu;
      const u = iu / Math.max(1, uSegments - 1);

      uvs[targetIdx * 2] = u;
      uvs[targetIdx * 2 + 1] = vBase;
      // Blend strand-coherent seed with tiny per-point variation for crisp pearl rhythm
      seeds[targetIdx] = strandSeed * 0.65 + rng() * 0.35;

      positions[targetIdx * 3] = (u - 0.5) * 16;
      positions[targetIdx * 3 + 1] = (vBase - 0.5) * 4;
      positions[targetIdx * 3 + 2] = 0;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aUv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -2), 18);
  return geometry;
}

export function createFilamentLinesGeometry(
  strandCount: number,
  uSteps: number
): THREE.BufferGeometry {
  const segmentsPerStrand = uSteps - 1;
  const totalVertices = strandCount * segmentsPerStrand * 2;
  const positions = new Float32Array(totalVertices * 3);
  const uvs = new Float32Array(totalVertices * 2);

  let writeIdx = 0;
  for (let s = 0; s < strandCount; s += 1) {
    const v = 0.08 + (s / Math.max(1, strandCount - 1)) * 0.84;
    for (let i = 0; i < segmentsPerStrand; i += 1) {
      const u0 = i / (uSteps - 1);
      const u1 = (i + 1) / (uSteps - 1);

      uvs[writeIdx * 2] = u0;
      uvs[writeIdx * 2 + 1] = v;
      positions[writeIdx * 3] = (u0 - 0.5) * 16;
      writeIdx += 1;

      uvs[writeIdx * 2] = u1;
      uvs[writeIdx * 2 + 1] = v;
      positions[writeIdx * 3] = (u1 - 0.5) * 16;
      writeIdx += 1;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aUv', new THREE.BufferAttribute(uvs, 2));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -2), 18);
  return geometry;
}

export function createBokehDustGeometry(count: number, seed: number): THREE.BufferGeometry {
  const rng = createRng(seed);
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const seeds = new Float32Array(count);
  const tones = new Float32Array(count);

  for (let i = 0; i < count; i += 1) {
    // Spread across the wide viewport with rich foreground & deep background separation
    const isForeground = i % 4 === 0;
    positions[i * 3] = (rng() - 0.5) * 18.0;
    positions[i * 3 + 1] = (rng() - 0.5) * 9.5;
    positions[i * 3 + 2] = isForeground ? 0.5 + rng() * 2.8 : -7.5 + rng() * 7.0;

    sizes[i] = isForeground ? 8.0 + rng() * 14.0 : 3.5 + rng() * 7.5;
    seeds[i] = rng();
    tones[i] = rng() > 0.42 ? 0.05 + rng() * 0.25 : 0.7 + rng() * 0.3;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geometry.setAttribute('aTone', new THREE.BufferAttribute(tones, 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -2), 18);
  return geometry;
}

export function createMetallicShardsInstancedGeometry(
  maxCount: number,
  seed: number
): THREE.InstancedBufferGeometry {
  const baseGeo = new THREE.OctahedronGeometry(0.022, 0);
  const instanced = new THREE.InstancedBufferGeometry();
  instanced.index = baseGeo.index;
  instanced.setAttribute('position', baseGeo.getAttribute('position'));
  instanced.setAttribute('normal', baseGeo.getAttribute('normal'));

  const rng = createRng(seed);
  const centers = new Float32Array(maxCount * 3);
  const params = new Float32Array(maxCount * 4);
  const tones = new Float32Array(maxCount);

  for (let i = 0; i < maxCount; i += 1) {
    const u = rng();
    centers[i * 3] = -7.8 + u * 15.6;
    centers[i * 3 + 1] = -2.4 + Math.pow(Math.max(0, 1 - u * 1.8), 1.8) * 2.8 + (rng() - 0.5) * 1.6;
    centers[i * 3 + 2] = -4.8 + rng() * 4.5;

    params[i * 4] = 0.14 + rng() * 0.26; // speed
    params[i * 4 + 1] = 0.18 + rng() * 0.45; // orbit radius
    params[i * 4 + 2] = rng() * Math.PI * 2; // phase
    params[i * 4 + 3] = 0.5 + rng() * 0.85; // scale

    tones[i] = rng() > 0.32 ? 0.0 : 0.85;
  }

  instanced.setAttribute('aOrbitCenter', new THREE.InstancedBufferAttribute(centers, 3));
  instanced.setAttribute('aOrbitParams', new THREE.InstancedBufferAttribute(params, 4));
  instanced.setAttribute('aShardTone', new THREE.InstancedBufferAttribute(tones, 1));
  instanced.instanceCount = maxCount;
  instanced.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -2), 18);
  return instanced;
}
