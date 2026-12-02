// Génère les icônes PNG sans dépendance : node tools/icons.js
const fs = require("fs"), path = require("path"), zlib = require("zlib");

const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (buf) => (buf.reduce((c, b) => table[(c ^ b) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc(body), body.length + 4);
  return out;
}

// Dessin sur une grille 100x100, tout dans la zone sûre (cercle de rayon 40) pour les icônes « maskable » :
// un disque rose, un triangle « lecture » blanc et deux arcs de boucle.
const inTri = (x, y) => x > 42 && x < 64 && Math.abs(y - 50) < (64 - x) * 0.58;
function color(x, y) {
  const r = Math.hypot(x - 50, y - 50);
  if (inTri(x, y)) return [255, 255, 255];
  if (r < 24) return [232, 69, 124];
  if (r > 29 && r < 33 && Math.abs(y - 50) > 7) return [232, 69, 124];
  return [22, 18, 28];
}

for (const size of [192, 512]) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const sum = [0, 0, 0];
    for (let i = 0; i < 9; i++) color(((x + (i % 3) / 3) / size) * 100, ((y + Math.floor(i / 3) / 3) / size) * 100).forEach((v, c) => (sum[c] += v));
    sum.forEach((v, c) => (raw[y * (size * 3 + 1) + 1 + x * 3 + c] = v / 9));
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head[8] = 8; head[9] = 2;
  fs.writeFileSync(path.join(__dirname, "..", `icon-${size}.png`),
    Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
}
