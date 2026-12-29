// Warm bamboo cylinder with wooden sticks and vermilion tip icon.
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function number(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([number(data.length), input, number(crc32(input))]);
}

function inRoundedRect(px, py, x0, y0, x1, y1, r) {
  const cx = Math.max(x0 + r, Math.min(x1 - r, px));
  const cy = Math.max(y0 + r, Math.min(y1 - r, py));
  return Math.hypot(px - cx, py - cy) <= r;
}

const BG = 0x355343;
const STICK = 0xefe0c2;
const TIP = 0xb34332;
const TUBE = 0xc59b61;
const TUBE_DARK = 0xa37b45;
const RIM = 0x5c4326;

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const px = (x + 0.5) / n;
      const py = (y + 0.5) / n;
      let col = BG;

      // Side sticks peeking out
      if (inRoundedRect(px, py, 0.31, 0.25, 0.39, 0.55, 0.02)) {
        col = py < 0.31 ? TIP : STICK;
      }
      if (inRoundedRect(px, py, 0.61, 0.27, 0.69, 0.55, 0.02)) {
        col = py < 0.33 ? TIP : STICK;
      }
      // Center drawn stick rising higher
      if (inRoundedRect(px, py, 0.45, 0.13, 0.55, 0.55, 0.025)) {
        col = py < 0.21 ? TIP : STICK;
      }

      // Cylinder mouth rim
      if (Math.hypot((px - 0.5) / 0.25, (py - 0.46) / 0.055) <= 1) {
        col = RIM;
      }

      // Bamboo cylinder body
      if (inRoundedRect(px, py, 0.25, 0.46, 0.75, 0.85, 0.06)) {
        col = px > 0.63 ? TUBE_DARK : TUBE;
        if (Math.abs(py - 0.58) <= 0.016 || Math.abs(py - 0.73) <= 0.016) {
          col = TUBE_DARK;
        }
      }

      data.writeUIntBE(col, y * (n * 3 + 1) + 1 + x * 3, 3);
    }
  }

  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([number(n), number(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
