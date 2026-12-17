// Each stroke is sampled by arc length. Reusing the same ranked samples across
// chapters gives every fragment a stable neighbourhood during a transition.
export type Vec = [number, number, number];
export type Stroke = Vec[];
const tau = Math.PI * 2;
const curve = (fn: (t: number) => Vec, steps = 96): Stroke =>
  Array.from({ length: steps + 1 }, (_, i) => fn(i / steps));

// A pleated band follows a closed trefoil. The longitudinal filaments and
// crossing seams use the same surface function so they meet at the folds.
function ribbon(u: number, v: number, inset = 0): Vec {
  const a = u * tau,
    radius = 0.76 + 0.32 * Math.cos(3 * a);
  const center: Vec = [
    radius * Math.cos(2 * a),
    radius * Math.sin(2 * a) * 0.83,
    0.46 * Math.sin(3 * a),
  ];
  const twist = 1.5 * a + 0.65 * Math.sin(3 * a),
    fold = 0.055 * Math.cos(Math.PI * v * 4) - inset;
  const width = 0.32 * v * Math.cos(twist) + fold * Math.sin(twist);
  return [
    center[0] + width * Math.cos(2 * a),
    center[1] + width * Math.sin(2 * a),
    center[2] + 0.32 * v * Math.sin(twist) - fold * Math.cos(twist),
  ];
}
function weave(): Stroke[] {
  const lines: Stroke[] = [];
  for (let k = 0; k < 34; k++)
    lines.push(curve((t) => ribbon(t, k / 16.5 - 1), 240));
  // Bias the seam spacing towards the crests. The diagonal braces read
  // as a triangular weave when the front lip passes across the camera.
  for (let k = 0; k < 72; k++) {
    lines.push(curve((t) => ribbon((k + t * 1.6) / 72, t * 2 - 1), 32));
    if (k % 2 === 0)
      lines.push(curve((t) => ribbon((k - t * 1.6) / 72, t * 2 - 1), 32));
  }
  // The reverse face follows the local ribbon normal around all three lobes.
  // Stitches wrap over alternating edges, revealing thickness at each crossing.
  for (let rail = 0; rail < 9; rail++)
    lines.push(curve((t) => ribbon(t, rail / 4 - 1, 0.074), 220));
  for (let seam = 0; seam < 48; seam++) {
    const side = seam % 2 ? 1 : -1;
    lines.push(
      curve(
        (t) => ribbon((seam + t * 0.42) / 48, side * (1 - 0.32 * t), 0.074 * t),
        10,
      ),
    );
  }
  return lines;
}
function foil(u: number, v: number, split: number): Vec {
  const end = u > 0.6 ? (u - 0.6) * 2.5 : 0;
  return [
    (u - 0.5) * 2.05 + end * split * 0.4,
    (v - 0.5) * 1.4 + 0.18 * Math.sin(u * 6 + v * 2) - end * split * 0.47,
    0.23 * Math.sin(5 * u + v * 2) + end * split * 0.36,
  ];
}
function membrane(split: boolean): Stroke[] {
  const lines: Stroke[] = [];
  for (let k = 0; k < 49; k++) {
    const v = k / 48;
    for (const [lo, hi] of [
      [0, 0.59],
      [0.62, 1],
    ])
      lines.push(
        curve((t) => {
          const u = lo + t * (hi - lo);
          const p = foil(u, v, split ? 1 : 0);
          if (lo > 0.6 && split) {
            p[0] += 0.17;
            p[1] -= 0.12;
          } else if (!split) p[2] += 0.22 * Math.asin(Math.sin(10 * u + 2 * v));
          // Adjacent plies share the tear and carry different depths.
          if (k % 6 === 1) {
            p[2] -= 0.068;
            p[1] -= 0.009;
          }
          return p;
        }, 52),
      );
  }
  return lines;
}
function seal(u: number, v: number): Vec {
  const a = u * tau,
    r = 0.74 + 0.23 * v + 0.095 * Math.cos(a * 3 + v * 2);
  return [
    r * Math.cos(a),
    r * Math.sin(a) * 0.72,
    0.29 * Math.sin(2 * a + v) + 0.22 * v,
  ];
}
function comparison(): Stroke[] {
  const lines: Stroke[] = [];
  for (let k = 0; k < 39; k++) {
    const v = k / 19 - 1;
    for (const [lo, hi] of [
      [0.03, 0.22],
      [0.32, 0.58],
      [0.68, 0.86],
    ])
      lines.push(
        curve((t) => {
          const a = lo + t * (hi - lo),
            p = seal(a, v);
          return [p[0] * 0.65 - 0.58, p[1] * 0.85 + 0.12, p[2] - 0.1];
        }, 32),
      );
    lines.push(
      curve((t) => {
        const p = seal(t, v);
        return [p[0] * 0.65 + 0.65, p[1] * 0.85 - 0.12, p[2] + 0.13];
      }, 100),
    );
  }
  return lines;
}
function archive(): Stroke[] {
  const lines: Stroke[] = [];
  for (let layer = 0; layer < 4; layer++)
    for (let k = 0; k < 16; k++)
      lines.push(
        curve((t) => {
          const p = seal(t, (k / 15) * 2 - 1);
          return [
            0.78 * p[0] + (layer - 1.5) * 0.21,
            0.37 * p[1] + (layer - 1.5) * 0.42,
            p[2] * 0.7,
          ];
        }),
      );
  for (let layer = 0; layer < 3; layer++)
    for (let joint = 0; joint < 5; joint++)
      lines.push(
        curve((t) => {
          const p = seal(joint / 5 + 0.055 * t, 0.4 - t * 0.8);
          return [
            0.78 * p[0] + (layer + t - 1.5) * 0.21,
            0.37 * p[1] + (layer + t - 1.5) * 0.42,
            0.7 * p[2],
          ];
        }, 18),
      );
  return lines;
}
export function strokes(stage: number): Stroke[] {
  if (stage === 0) return weave();
  if (stage === 1 || stage === 2) return membrane(stage === 1);
  if (stage === 7) return archive();
  if (stage === 8) return comparison();
  if (stage !== 9)
    throw new RangeError('Protocol poses have assigned particle roles');
  const lines: Stroke[] = [];
  // The same open, nested angular C used in the masthead.
  for (let k = 0; k < 36; k++) {
    const band = Math.floor(k / 12),
      r = 0.44 + band * 0.195 + (k % 12) * 0.008;
    lines.push(
      curve((t) => {
        const u = t * 5,
          a = ((Math.floor(u) + 0.5) * tau) / 6,
          b = a + tau / 6,
          f = u - Math.floor(u);
        return [
          r * (Math.cos(a) * (1 - f) + Math.cos(b) * f),
          r * (Math.sin(a) * (1 - f) + Math.sin(b) * f),
          0.1 * Math.sin(((k % 12) / 11) * Math.PI) + 0.095 * band,
        ];
      }, 60),
    );
  }
  return lines;
}
// Custody, authorisation, reconstruction and completion share *material*
// coordinates. Each group keeps its identity, including the idle third share.
const custodyCenters: Vec[] = [
  [-0.86, 0.44, 0.05],
  [0.88, 0.32, -0.12],
  [0.18, -0.85, -0.16],
];
const portalCorners = [
  [-0.38, -0.56],
  [0.38, -0.56],
  [0.52, -0.4],
  [0.52, 0.4],
  [0.38, 0.56],
  [-0.38, 0.56],
  [-0.52, 0.4],
  [-0.52, -0.4],
];
function protocolPoint(
  stage: number,
  group: number,
  u: number,
  v: number,
): Vec {
  const a = tau * u;
  // Before authorisation the three windings fill the field. The filaments
  // that will describe the two boundaries are nested in their outer layers.
  if (stage === 3 && group === 8)
    return [-0.24 + 0.12 * u, 0.81 + 0.04 * v, 0.42 + 0.03 * Math.sin(a)];
  const dormant = stage === 3 && group >= 3;
  if (dormant) group = (group - 3) % 3;
  if (group < 3) {
    if (stage >= 5 && group < 2) {
      // The two share populations interleave in a short spindle, behind the
      // output plane. Neither population participates in document delivery.
      const winding = 3 * a + group * Math.PI,
        r = 0.063 + 0.021 * v;
      return [
        -0.38 + 0.26 * u,
        -0.15 + r * Math.cos(winding),
        -0.12 + r * Math.sin(winding),
      ];
    }
    const [x, y, z] = custodyCenters[group],
      phi = a + 0.72 * group,
      r =
        (stage === 3 ? 0.31 : 0.225) +
        0.075 * v +
        0.048 * Math.cos(3 * a) +
        (dormant ? 0.047 : 0);
    return [
      x + r * Math.cos(phi),
      y + 0.85 * r * Math.sin(phi),
      z + 0.14 * Math.sin(2 * phi + v),
    ];
  }
  if (group === 3) {
    // Curved cross-sections delimit a hollow processing chamber.
    const z = v * 0.42,
      r = 0.49 + 0.12 * Math.cos(v * 2.5);
    // Leave the front wall cut away in the processing close-up.
    // Diagonal mullions brace the chamber between the circumferential ribs.
    const rib = Math.round((v + 1) * 13.5);
    const brace = rib % 4 === 0;
    const axial = brace ? (u * 2 - 1) * 0.42 : z;
    const sweep = brace ? (rib / 27 + u * 0.19) % 1 : u;
    const arc = stage >= 5 ? 0.61 * tau * sweep + 0.44 : tau * sweep;
    const radius = r - (rib % 4 === 1 ? 0.052 : 0);
    return [
      radius * Math.cos(arc),
      radius * Math.sin(arc) * 0.9,
      axial + 0.085 * Math.sin(3 * arc),
    ];
  }
  if (group === 7) {
    // The encrypted lamina is a separate population from the custodians.
    const y = v * 0.36,
      x = (u - 0.5) * 0.83,
      crease = Math.asin(Math.sin(12 * u + 1.2 * v));
    return stage === 4
      ? [x * 0.58, y * 0.91, 0.13 * crease - 0.22]
      : [
          x,
          y + 0.018 * Math.sin(4 * u + v),
          0.09 + 0.053 * Math.sin(6 * u + v),
        ];
  }
  if (group === 8) {
    // A signed request approaches the entry collar, then seats in its rim.
    const q = (v + 1) * 0.5,
      angle = tau * (u * 0.12 + 0.13);
    return stage === 4
      ? [0.64 * Math.cos(angle), 0.56 * Math.sin(angle), 0.3 + 0.13 * q]
      : [0.45 * Math.cos(angle), 0.4 * Math.sin(angle), -0.31 + 0.024 * q];
  }
  if (group === 4) {
    // Request filaments arrive at the first rim and interlock.
    const q = (v + 1) * 0.5;
    if (stage === 4) {
      // Signed filaments lock into the teeth of the authorisation rim.
      const blade = Math.floor(u * 9),
        tip = (u * 9) % 1,
        r = 0.34 + 0.27 * tip;
      const theta = ((blade + tip * 0.88) * tau) / 9 + 0.14 * q;
      return [r * Math.cos(theta), r * Math.sin(theta), 0.32 + 0.12 * tip];
    }
    return [
      (0.5 + q * 0.03) * Math.cos(a),
      (0.5 + q * 0.03) * Math.sin(a),
      -0.32,
    ];
  }
  if (group === 5 && stage >= 5) {
    // A repeated session-specific line is woven into the output.
    const band = Math.floor((v + 1) * 2.49);
    const y =
      -0.29 +
      band * 0.145 +
      0.061 * Math.sin(13 * u + band * 0.43) +
      0.022 * Math.sin(24 * u);
    return [(u - 0.5) * 0.83, y, 0.103 + 0.053 * Math.sin(6 * u + y / 0.36)];
  }
  // Section through a chamfered exit portal. Stowed sill rails turn upright
  // and laminate into a deep jamb when the completion receipt is committed.
  const seg = Math.min(7, Math.floor(u * 8)),
    t = u * 8 - seg;
  const from = portalCorners[seg],
    to = portalCorners[(seg + 1) % 8];
  const y = from[0] + (to[0] - from[0]) * t,
    z = from[1] + (to[1] - from[1]) * t;
  if (group === 9) {
    // The receipt is a separate, folded spline that seats across the jamb.
    return stage < 6
      ? [
          0.35 + 0.075 * Math.cos(a),
          -0.38 + 0.075 * Math.sin(a),
          -0.2 + 0.03 * v,
        ]
      : [0.53 + 0.08 * v, 0.48 + 0.015 * Math.cos(a), z * 0.87];
  }
  if (stage < 6) return [0.5 + 0.1 * v, y * 0.2 - 0.48, z * 0.85];
  const lip = 0.92 + 0.08 * Math.cos(3 * Math.PI * v);
  // Cross-braced spacers connect the two machined faces of the portal.
  if (Math.round((v + 1) * 13.5) % 5 === 0) {
    const axial = (t * 2 - 1) * 0.14;
    return [
      0.55 + axial,
      from[0] + 0.26 * (to[0] - from[0]) * t,
      from[1] + 0.26 * (to[1] - from[1]) * t,
    ];
  }
  return [0.55 + 0.14 * v, y * lip, z * lip];
}

const roleLanes = [
  0, 1, 2, 3, 4, 5, 6, 7, 0, 1, 2, 3, 4, 5, 6, 7, 0, 1, 2, 3, 4, 5, 6, 7, 3, 4,
  6, 7, 7, 7, 8, 9,
];
export function protocolRole(index: number) {
  return roleLanes[index % roleLanes.length];
}
export function buildPose(stage: number, count: number) {
  if (stage < 3 || stage > 6) return sample(strokes(stage), count);
  const data = new Float32Array(count * 4),
    rand = random(32491);
  for (let i = 0; i < count; i++) {
    // Balanced populations at all three budgets, independent of arrival order.
    const group = protocolRole(i);
    const u = rand(),
      v = Math.floor(rand() * 28) / 13.5 - 1;
    const p = protocolPoint(stage, group, u, v),
      q = protocolPoint(stage, group, u + 0.001, v);
    for (let k = 0; k < 3; k++) data[i * 4 + k] = p[k] + (rand() - 0.5) * 0.006;
    data[i * 4 + 3] = Math.atan2(q[1] - p[1], q[0] - p[0]);
  }
  return data;
}
export function random(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export function sample(lines: Stroke[], count: number) {
  const rand = random(32491),
    segments: { a: Vec; b: Vec; end: number }[] = [];
  let total = 0;
  for (const line of lines)
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1],
        b = line[i],
        length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      if (length > 1e-6) {
        total += length;
        segments.push({ a, b, end: total });
      }
    }
  const data = new Float32Array(count * 4),
    keys = new Uint32Array(count),
    order = new Uint32Array(count);
  let index = 0;
  for (let i = 0; i < count; i++) {
    const distance = (total * (i + rand())) / count;
    while (index < segments.length - 1 && segments[index].end < distance)
      index++;
    const { a, b, end } = segments[index],
      start = index ? segments[index - 1].end : 0;
    const t = (distance - start) / (end - start),
      offset = i * 4;
    for (let k = 0; k < 3; k++)
      data[offset + k] =
        a[k] + (b[k] - a[k]) * t + (rand() - 0.5) * (k === 2 ? 0.022 : 0.007);
    data[offset + 3] = Math.atan2(b[1] - a[1], b[0] - a[0]);
    // Hilbert order keeps adjacent identities close through folds in either axis.
    let x = Math.max(0, Math.min(255, Math.floor((data[offset] + 1.5) * 85)));
    let y = Math.max(
        0,
        Math.min(255, Math.floor((data[offset + 1] + 1.5) * 85)),
      ),
      key = 0;
    for (let bit = 128; bit; bit >>= 1) {
      const rx = Number((x & bit) !== 0),
        ry = Number((y & bit) !== 0);
      key += bit * bit * ((3 * rx) ^ ry);
      if (!ry) {
        if (rx) {
          x = bit - 1 - x;
          y = bit - 1 - y;
        }
        const swap = x;
        x = y;
        y = swap;
      }
    }
    keys[i] = key;
    order[i] = i;
  }
  order.sort((a, b) => keys[a] - keys[b]);
  const sorted = new Float32Array(data.length);
  for (let i = 0; i < count; i++)
    for (let k = 0; k < 4; k++) sorted[i * 4 + k] = data[order[i] * 4 + k];
  return sorted;
}
