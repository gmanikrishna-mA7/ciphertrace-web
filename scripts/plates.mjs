// Run with Node 22.18+ (built-in TypeScript type stripping).
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = mkdtempSync(join(tmpdir(), 'ciphertrace-plate-'));
import { frameAt, projectLandmark } from '../src/scene/framing.ts';
import { buildPose, random } from '../src/scene/formations.ts';
try {
  for (let stage = 0; stage < 10; stage++) {
    const n = 14000,
      points = buildPose(stage, n),
      rand = random(9007),
      ink = Array.from({ length: 24 }, () => []);
    for (let i = 0; i < n; i++) {
      let [x, y, z, a] = points.subarray(i * 4, i * 4 + 4);
      const size = rand(),
        dust = rand(),
        tone = rand();
      if (dust > 0.977) {
        x += Math.cos(90 * tone) * (0.14 + size * 0.39);
        y += Math.sin(90 * tone) * (0.14 + size * 0.39);
      }
      const [px, py] = projectLandmark(stage, [x, y, z]);
      const depth =
        Math.sin(frameAt(stage, 1)) * x + Math.cos(frameAt(stage, 1)) * z;
      const f = 400 / (1 - depth * 0.22);
      const w = ((2.5 + size * 4.0) * f) / 380;
      const u = 500 + px * 10,
        v = 500 + py * 10,
        dx = Math.cos(a - 0.19) * w,
        dy = -Math.sin(a - 0.19) * w;
      const index =
        Math.min(
          11,
          Math.max(
            0,
            Math.floor(
              (0.42 +
                0.005 * px +
                -0.003 * py +
                0.26 * tone +
                0.1 * Math.sin(7 * py + 6 * px)) *
                12,
            ),
          ),
        ) + (px - 0.25 * py < -5 ? 0 : 12);
      ink[index].push(
        'M' +
          (u - dx * 0.5).toFixed(1) +
          ' ' +
          (v - dy * 0.5).toFixed(1) +
          'l' +
          dx.toFixed(1) +
          ' ' +
          dy.toFixed(1) +
          ' ' +
          (-dx * 0.7 - dy * 0.42).toFixed(1) +
          ' ' +
          (-dy * 0.7 + dx * 0.42).toFixed(1) +
          'z',
      );
    }
    const paths = ink.map((d, i) => {
      const k = (i % 12) / 11,
        start = i < 12 ? [55, 78, 77] : [76, 57, 39],
        end = i < 12 ? [176, 187, 171] : [216, 189, 149];
      const fill = start.map((c, j) => Math.round(c + (end[j] - c) * k));
      return (
        '<path fill="rgb(' + fill.join(' ') + ')" d="' + d.join('') + '"/>'
      );
    });
    writeFileSync(
      join(dir, 'plate.svg'),
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000">' +
        paths.join('') +
        '</svg>',
    );
    execFileSync(
      'magick',
      [
        '-background',
        'none',
        join(dir, 'plate.svg'),
        '-resize',
        '860x860',
        '-quality',
        '90',
        fileURLToPath(
          new URL('../public/plates/' + stage + '.webp', import.meta.url),
        ),
      ],
      { stdio: 'inherit' },
    );
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
