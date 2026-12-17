// Desktop centre in viewport units, camera yaw, camera pitch, and dolly factor.
// Composition shifts continuously under native scroll. The mobile plot has
// its own reserved region while retaining the same changes of viewpoint.
const views = [
  [71, -0.38, 0.26, 1.1],
  [23, 0.27, -0.16, 0.8],
  [26, -0.12, 0.35, 0.94],
  [52, -0.12, 0.14, 0.82],
  [34, -0.24, 0.17, 0.91],
  [30, -0.59, 0.34, 1.17],
  [32, -0.78, 0.13, 0.97],
  [68, 0.24, 0.22, 1.00],
  [68, -0.17, 0.13, 0.98],
  [50, -0.28, 0.18, 0.69],
];
export function frameAt(progress: number, axis: number) {
  const i = Math.max(0, Math.min(9, Math.floor(progress)));
  const local = Math.max(0, Math.min(1, progress - i));
  // Hold the cutaway until the marked output clears the exit jamb.
  const t = i === 6 ? Math.max(0, (local - 0.31) / 0.69) : local,
    e = t * t * (3 - 2 * t);
  return (
    views[i][axis] + (views[Math.min(9, i + 1)][axis] - views[i][axis]) * e
  );
}

export function projectLandmark(
  stage: number,
  point: readonly number[],
  aspect = 1,
) {
  const [x, y, z] = point,
    yaw = frameAt(stage, 1),
    pitch = frameAt(stage, 2);
  const x1 = x * Math.cos(yaw) - z * Math.sin(yaw),
    z1 = x * Math.sin(yaw) + z * Math.cos(yaw);
  const y1 = y * Math.cos(pitch) - z1 * Math.sin(pitch),
    depth = y * Math.sin(pitch) + z1 * Math.cos(pitch);
  const f =
    50 /
    (Math.tan((17 * Math.PI) / 180) *
      (Math.max(4.15, 3.65 / aspect) / frameAt(stage, 3) - depth));
  return [
    (x1 * Math.cos(-0.19) - y1 * Math.sin(-0.19)) * f,
    -(x1 * Math.sin(-0.19) + y1 * Math.cos(-0.19)) * f,
  ];
}
