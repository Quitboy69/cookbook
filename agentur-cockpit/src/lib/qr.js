// QR-Codes ohne Bibliothek: Text -> SVG. Byte-Modus, Fehlerkorrektur M (liest auch bei Spiegelungen), Versionen 1 bis 40.
const EC_PER_BLOCK = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28];
const BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49];

// Rechnen im Galois-Feld 2^8 (Polynom 0x11d)
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x;
  LOG[x] = i;
  x = (x << 1) ^ (x & 0x80 ? 0x11d : 0);
}
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function reedSolomon(data, degree) {
  let gen = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(gen.length + 1).fill(0);
    gen.forEach((g, j) => {
      next[j] ^= g;
      next[j + 1] ^= mul(g, EXP[i]);
    });
    gen = next;
  }
  const rest = new Array(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ rest.shift();
    rest.push(0);
    for (let i = 0; i < degree; i++) rest[i] ^= mul(gen[i + 1], factor);
  }
  return rest;
}

/** Wie viele Datenmodule passen in eine Version (ohne Muster und Formatangaben)? */
function rawModules(v) {
  let n = (16 * v + 128) * v + 64;
  if (v >= 2) {
    const align = Math.floor(v / 7) + 2;
    n -= (25 * align - 10) * align - 55;
    if (v >= 7) n -= 36;
  }
  return n;
}
const codewords = (v) => Math.floor(rawModules(v) / 8);
const dataBytes = (v) => codewords(v) - EC_PER_BLOCK[v] * BLOCKS[v];

function encode(text) {
  const bytes = [...new TextEncoder().encode(text)];
  let v = 1;
  while (v <= 40 && 4 + (v < 10 ? 8 : 16) + bytes.length * 8 > dataBytes(v) * 8) v++;
  if (v > 40) throw new Error('Text zu lang für einen QR-Code');
  const bits = [];
  const put = (value, length) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  put(0b0100, 4);
  put(bytes.length, v < 10 ? 8 : 16);
  for (const b of bytes) put(b, 8);
  const capacity = dataBytes(v) * 8;
  put(0, Math.min(4, capacity - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(Number.parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0xec; data.length < capacity / 8; pad ^= 0xec ^ 0x11) data.push(pad);

  // In Bloecke teilen, Fehlerkorrektur anhaengen, verschraenken
  const total = codewords(v);
  const blocks = BLOCKS[v];
  const ec = EC_PER_BLOCK[v];
  const short = blocks - (total % blocks);
  const shortLength = Math.floor(total / blocks) - ec;
  const parts = [];
  for (let i = 0, k = 0; i < blocks; i++) {
    const length = shortLength + (i < short ? 0 : 1);
    const d = data.slice(k, k + length);
    k += length;
    parts.push({ d, e: reedSolomon(d, ec) });
  }
  const out = [];
  for (let i = 0; i <= shortLength; i++) for (const p of parts) if (i < p.d.length) out.push(p.d[i]);
  for (let i = 0; i < ec; i++) for (const p of parts) out.push(p.e[i]);
  return { v, out };
}

const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** QR-Code als Quadrat aus true (dunkel) und false. */
export function qrMatrix(text) {
  const { v, out } = encode(text);
  const size = v * 4 + 17;
  const m = Array.from({ length: size }, () => new Array(size).fill(false));
  const fixed = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, dark) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    m[y][x] = dark;
    fixed[y][x] = true;
  };
  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy));
      set(cx + dx, cy + dy, d !== 2 && d !== 4);
    }
  }
  const align = [];
  if (v > 1) {
    const n = Math.floor(v / 7) + 2;
    const step = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2;
    for (let pos = size - 7; align.length < n - 1; pos -= step) align.unshift(pos);
    align.unshift(6);
  }
  const last = align.length - 1;
  align.forEach((cy, i) => align.forEach((cx, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));

  const format = (mask) => {
    const data = mask; // Fehlerkorrektur M hat die Kennung 00
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;
    const bit = (i) => ((bits >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
  };
  format(0);
  if (v >= 7) {
    let rem = v;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = (v << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3), b = Math.floor(i / 3);
      set(a, b, dark);
      set(b, a, dark);
    }
  }

  // Daten im Zickzack von rechts unten
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let k = 0; k < size; k++) for (let j = 0; j < 2; j++) {
      const x = right - j;
      const y = ((right + 1) & 2) === 0 ? size - 1 - k : k;
      if (!fixed[y][x] && i < out.length * 8) {
        m[y][x] = ((out[i >>> 3] >>> (7 - (i & 7))) & 1) === 1;
        i++;
      }
    }
  }

  const flip = (mask) => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y][x] && MASKS[mask](x, y)) m[y][x] = !m[y][x];
  };
  let best = 0;
  let low = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    flip(mask);
    format(mask);
    const p = penalty(m);
    if (p < low) {
      low = p;
      best = mask;
    }
    flip(mask);
  }
  flip(best);
  format(best);
  return m;
}

/** Bewertung nach Norm: lange Reihen, 2x2-Felder, Suchmuster-Doppelgaenger, Ungleichgewicht. */
function penalty(m) {
  const size = m.length;
  let sum = 0;
  let dark = 0;
  const line = (at) => {
    let run = 1;
    for (let i = 1; i <= size; i++) {
      if (i < size && at(i) === at(i - 1)) run++;
      else {
        if (run >= 5) sum += run - 2;
        run = 1;
      }
    }
    for (let i = 0; i + 7 <= size; i++) {
      if (!(at(i) && !at(i + 1) && at(i + 2) && at(i + 3) && at(i + 4) && !at(i + 5) && at(i + 6))) continue;
      const light = (from, to) => {
        for (let k = from; k < to; k++) if (k >= 0 && k < size && at(k)) return false;
        return true;
      };
      if (light(i - 4, i) || light(i + 7, i + 11)) sum += 40;
    }
  };
  for (let k = 0; k < size; k++) {
    line((i) => m[k][i]);
    line((i) => m[i][k]);
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (m[y][x]) dark++;
    if (x && y && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x] && m[y][x] === m[y - 1][x - 1]) sum += 3;
  }
  return sum + Math.floor(Math.abs((dark * 100) / (size * size) - 50) / 5) * 10;
}

/** QR-Code als SVG: weiche Punkte, runde Ecken. Der helle Rand gehoert dazu, sonst lesen Kameras ihn schlechter. */
export function qrSvg(text, { dark = '#1d0f38', light = '#fffdf8', label = 'QR-Code' } = {}) {
  const m = qrMatrix(text);
  const size = m.length;
  const eye = (x, y) => (x < 7 && y < 7) || (x >= size - 7 && y < 7) || (x < 7 && y >= size - 7);
  let dots = '';
  m.forEach((row, y) => row.forEach((on, x) => {
    if (!on || eye(x, y)) return;
    // Waagrecht verbinden, damit der Code auch klein gestochen scharf bleibt
    let end = x;
    while (row[end + 1] && !eye(end + 1, y)) end++;
    if (x && row[x - 1] && !eye(x - 1, y)) return;
    dots += `M${x + 0.5} ${y + 0.5}h${end - x || 0.001}`;
  }));
  const eyes = [[0, 0], [size - 7, 0], [0, size - 7]]
    .map(([x, y]) => `<path fill-rule="evenodd" d="M${x + 2} ${y}h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2zm.2 1a1.2 1.2 0 0 0-1.2 1.2v2.6a1.2 1.2 0 0 0 1.2 1.2h2.6a1.2 1.2 0 0 0 1.2-1.2v-2.6a1.2 1.2 0 0 0-1.2-1.2z"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx=".9"/>`)
    .join('');
  const esc = String(label).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  return `<svg xmlns="http://www.w3.org/2000/svg" class="qr" viewBox="-4 -4 ${size + 8} ${size + 8}" role="img" aria-label="${esc}"><rect x="-4" y="-4" width="${size + 8}" height="${size + 8}" rx="3" fill="${light}"/><path d="${dots}" stroke="${dark}" stroke-width=".94" stroke-linecap="round" fill="none"/><g fill="${dark}">${eyes}</g></svg>`;
}
