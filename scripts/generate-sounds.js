/**
 * Synthesises the app's sound effects (original work, no third-party audio).
 * Writes 16-bit mono WAV files to assets/sounds/.
 * Usage: node scripts/generate-sounds.js
 */
/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('fs');
const path = require('path');

const RATE = 22050;
let seed = 12345;
const noise = () => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x3fffffff - 1;
};

/** Wooden "tock": filtered noise burst plus a damped low resonance. */
function knock(buf, at, gain, pitch) {
  const start = Math.floor(at * RATE);
  let lp = 0;
  for (let i = 0; i < RATE * 0.12; i++) {
    const t = i / RATE;
    lp += 0.35 * (noise() - lp);
    const body = Math.sin(2 * Math.PI * pitch * t) * Math.exp(-t * 55);
    const click = lp * Math.exp(-t * 160);
    buf[start + i] = (buf[start + i] || 0) + gain * (0.75 * body + 0.6 * click);
  }
}

function tone(buf, at, dur, freq, gain, decay = 6) {
  const start = Math.floor(at * RATE);
  for (let i = 0; i < RATE * dur; i++) {
    const t = i / RATE;
    const env = Math.min(1, t * 200) * Math.exp(-t * decay);
    const v = Math.sin(2 * Math.PI * freq * t) + 0.3 * Math.sin(4 * Math.PI * freq * t);
    buf[start + i] = (buf[start + i] || 0) + gain * env * v;
  }
}

function write(name, seconds, draw) {
  const buf = new Float32Array(Math.ceil(RATE * seconds));
  draw(buf);
  let peak = 0;
  for (const v of buf) peak = Math.max(peak, Math.abs(v));
  const scale = peak > 0 ? 0.85 / peak : 1;
  const data = Buffer.alloc(buf.length * 2);
  buf.forEach((v, i) =>
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v * scale)) * 32767), i * 2),
  );
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  const out = path.join(__dirname, '..', 'assets', 'sounds', `${name}.wav`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, Buffer.concat([header, data]));
  console.log(`${name}.wav ${(44 + data.length) / 1000} kB`);
}

write('move', 0.15, (b) => knock(b, 0, 1, 180));
write('capture', 0.22, (b) => {
  knock(b, 0, 1, 150);
  knock(b, 0.045, 0.8, 230);
});
write('check', 0.35, (b) => {
  knock(b, 0, 0.8, 180);
  tone(b, 0.02, 0.3, 880, 0.35, 12);
});
write('castle', 0.3, (b) => {
  knock(b, 0, 1, 180);
  knock(b, 0.12, 0.9, 200);
});
write('promote', 0.5, (b) => {
  knock(b, 0, 0.8, 180);
  tone(b, 0.05, 0.2, 660, 0.3, 10);
  tone(b, 0.17, 0.3, 990, 0.3, 8);
});
write('game-end', 0.9, (b) => {
  tone(b, 0, 0.8, 523.25, 0.3, 4);
  tone(b, 0.12, 0.7, 659.25, 0.3, 4);
  tone(b, 0.24, 0.6, 783.99, 0.3, 4);
});
write('low-time', 0.45, (b) => {
  tone(b, 0, 0.15, 1046.5, 0.4, 20);
  tone(b, 0.22, 0.15, 1046.5, 0.4, 20);
});
write('error', 0.2, (b) => tone(b, 0, 0.18, 220, 0.4, 14));
