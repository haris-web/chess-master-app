/**
 * Generates the launcher icon, Android adaptive-icon layers, splash image and
 * favicon from the king geometry in src/components/common/BrandMark.tsx.
 * Pure Node (zlib only) so it runs offline with no extra dependencies.
 *
 *   node scripts/generate-icons.js
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// Keep in sync with KING_SHAPES in BrandMark.tsx (100×100 design box).
const K = {
  rects: [
    { x: 46, y: 8, w: 8, h: 19, r: 2 },
    { x: 40, y: 13, w: 20, h: 7, r: 2 },
    { x: 35, y: 43, w: 30, h: 7, r: 3 },
    { x: 26, y: 78, w: 48, h: 11, r: 3.5 },
  ],
  circle: { cx: 50, cy: 34, r: 9.5 },
  body: [
    [39, 50],
    [61, 50],
    [67, 77],
    [33, 77],
  ],
};

const JADE = [0x1f, 0x3d, 0x33];
const JADE_LIGHT = [0x24, 0x5c, 0x49];
const BRASS = [0xe2, 0xc2, 0x86];
const WHITE = [0xff, 0xff, 0xff];

function inRoundRect(px, py, { x, y, w, h, r }) {
  if (px < x || py < y || px > x + w || py > y + h) return false;
  const cx = Math.min(Math.max(px, x + r), x + w - r);
  const cy = Math.min(Math.max(py, y + r), y + h - r);
  return (px - cx) ** 2 + (py - cy) ** 2 <= r * r;
}

function inPolygon(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function inKing(u, v) {
  if (K.rects.some((r) => inRoundRect(u, v, r))) return true;
  if ((u - K.circle.cx) ** 2 + (v - K.circle.cy) ** 2 <= K.circle.r ** 2) return true;
  return inPolygon(u, v, K.body);
}

/**
 * @param size output px
 * @param opts.bg  null (transparent) or {color, radius (fraction of size), inset (fraction)}
 * @param opts.king {color, scale (fraction of size the 100-box occupies), dy (fraction)}
 */
function render(size, opts) {
  const SS = 4;
  const data = Buffer.alloc(size * size * 4);
  const kScale = (opts.king.scale * size) / 100;
  const kOffX = (size - opts.king.scale * size) / 2;
  const kOffY = (size - opts.king.scale * size) / 2 + (opts.king.dy || 0) * size;
  const bg = opts.bg;
  const bgRect = bg
    ? {
        x: bg.inset * size,
        y: bg.inset * size,
        w: size - 2 * bg.inset * size,
        h: size - 2 * bg.inset * size,
        r: bg.radius * size,
      }
    : null;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let bgCov = 0;
      let kCov = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = x + (sx + 0.5) / SS;
          const py = y + (sy + 0.5) / SS;
          if (bgRect && inRoundRect(px, py, bgRect)) bgCov++;
          if (inKing((px - kOffX) / kScale, (py - kOffY) / kScale)) kCov++;
        }
      }
      const n = SS * SS;
      const a1 = bg ? bgCov / n : 0;
      const a2 = kCov / n;
      // "over" compositing: king over background over transparent.
      const outA = a2 + a1 * (1 - a2);
      const i = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) {
        const bgC = bg ? bg.color[c] : 0;
        const v = outA === 0 ? 0 : (opts.king.color[c] * a2 + bgC * a1 * (1 - a2)) / outA;
        data[i + c] = Math.round(v);
      }
      data[i + 3] = Math.round(outA * 255);
    }
  }
  return encodePNG(size, size, data);
}

function crc32(buf) {
  let c;
  let crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function encodePNG(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const out = path.join(__dirname, '..', 'assets');
const jobs = [
  // Legacy / store icon: full-bleed jade square, launcher applies its own mask.
  [
    'icon.png',
    1024,
    { bg: { color: JADE, radius: 0, inset: 0 }, king: { color: BRASS, scale: 0.62 } },
  ],
  // Adaptive icon layers (108dp canvas, keep art inside the 66dp safe circle ≈ 61%).
  ['android-icon-foreground.png', 1024, { bg: null, king: { color: BRASS, scale: 0.46 } }],
  ['android-icon-monochrome.png', 1024, { bg: null, king: { color: WHITE, scale: 0.46 } }],
  // Splash: rounded tile so it reads on both light and dark splash backgrounds.
  [
    'splash-icon.png',
    512,
    { bg: { color: JADE_LIGHT, radius: 0.24, inset: 0 }, king: { color: BRASS, scale: 0.7 } },
  ],
  [
    'favicon.png',
    48,
    { bg: { color: JADE, radius: 0.22, inset: 0 }, king: { color: BRASS, scale: 0.8 } },
  ],
];

for (const [file, size, opts] of jobs) {
  fs.writeFileSync(path.join(out, file), render(size, opts));
  console.log(`wrote assets/${file} (${size}×${size})`);
}
