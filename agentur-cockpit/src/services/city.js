// Stadtdaten fuer die 3D-Ansicht: echte Haeuser, Strassen, Wasser und Parks rund um den Ort.
// Quelle: OpenFreeMap (kostenlos, ohne Schluessel, gewerbliche Nutzung erlaubt) – Pflichtangabe:
// "OpenFreeMap © OpenMapTiles Data from OpenStreetMap". Die Daten werden einmal geladen, kompakt gespeichert
// (data/stadt) und danach vom eigenen Server ausgeliefert – ohne Internet laeuft die Stadt also weiter.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { config } from '../config.js';
import { REAL_CLIENTS, get } from '../db.js';
import { getSettings } from '../settings.js';
import { slugify } from './clients.js';
import { geocode } from './leadfinder.js';

const VERSION = 2;
const ZOOM = 14;
export const RADIUS = 1900; // Meter rund um die Mitte
const UNIT = 0.25; // gespeichert wird in Viertelmetern (Int16 reicht fuer ±8 km)
const MAX_AGE_DAYS = 120;
const TILEJSON = 'https://tiles.openfreemap.org/planet';
const WELS = { lat: 48.1575, lon: 14.0289, name: 'Wels' };

// ---------------------------------------------------------------------------
// Vektorkacheln lesen (Mapbox Vector Tile, Protobuf)
// ---------------------------------------------------------------------------
class Reader {
  constructor(buf, pos = 0, end = buf.length) {
    this.buf = buf;
    this.pos = pos;
    this.end = end;
  }
  varint() {
    let result = 0;
    let shift = 1;
    let byte;
    do {
      if (this.pos >= this.end) throw new Error('Kachel unvollständig');
      byte = this.buf[this.pos++];
      result += (byte & 0x7f) * shift;
      shift *= 128;
    } while (byte & 0x80);
    return result;
  }
  bytes() {
    const len = this.varint();
    const r = new Reader(this.buf, this.pos, Math.min(this.end, this.pos + len));
    this.pos += len;
    return r;
  }
  text() {
    const r = this.bytes();
    return r.buf.toString('utf8', r.pos, r.end);
  }
  skip(wire) {
    if (wire === 0) this.varint();
    else if (wire === 1) this.pos += 8;
    else if (wire === 2) this.pos += this.varint();
    else if (wire === 5) this.pos += 4;
    else throw new Error('Unbekanntes Kachelformat');
  }
  /** Alle Felder durchgehen: fn(feldnummer, leser, wire) – nicht gelesene Felder werden uebersprungen. */
  each(fn) {
    while (this.pos < this.end) {
      const key = this.varint();
      const before = this.pos;
      fn(key >> 3, this, key & 7);
      if (this.pos === before) this.skip(key & 7);
    }
  }
}

function readValue(r) {
  let value = null;
  r.each((field, f, wire) => {
    if (field === 1) value = f.text();
    else if (field === 2) (value = f.buf.readFloatLE(f.pos)), (f.pos += 4);
    else if (field === 3) (value = f.buf.readDoubleLE(f.pos)), (f.pos += 8);
    else if (field === 4 || field === 5) value = f.varint();
    else if (field === 6) {
      const n = f.varint();
      value = n % 2 ? -(n + 1) / 2 : n / 2;
    } else if (field === 7) value = Boolean(f.varint());
    else f.skip(wire);
  });
  return value;
}

const unzigzag = (n) => (n >>> 1) ^ -(n & 1);

function readGeometry(r, type) {
  const parts = [];
  let x = 0;
  let y = 0;
  let part = null;
  while (r.pos < r.end) {
    const head = r.varint();
    const cmd = head & 7;
    let count = head >> 3;
    if (cmd === 7) {
      if (part) part.closed = true;
      continue;
    }
    while (count-- > 0) {
      x += unzigzag(r.varint());
      y += unzigzag(r.varint());
      if (cmd === 1) {
        part = [];
        parts.push(part);
      }
      part.push(x, y);
    }
  }
  return type === 1 ? parts : parts.filter((p) => p.length >= (type === 3 ? 6 : 4));
}

/** Gewuenschte Ebenen einer Kachel: { building: [{ type, tags, parts }], ... } */
export function readTile(buf, wanted) {
  if (buf[0] === 0x1f && buf[1] === 0x8b) buf = zlib.gunzipSync(buf);
  const out = {};
  new Reader(buf).each((field, r) => {
    if (field !== 3) return;
    const layer = r.bytes();
    let name = '';
    const keys = [];
    const values = [];
    const features = [];
    let extent = 4096;
    layer.each((f, l) => {
      if (f === 1) name = l.text();
      else if (f === 2) features.push(l.bytes());
      else if (f === 3) keys.push(l.text());
      else if (f === 4) values.push(readValue(l.bytes()));
      else if (f === 5) extent = l.varint();
    });
    if (!wanted.includes(name)) return;
    out[name] = {
      extent,
      features: features.map((feat) => {
        let type = 0;
        let geometry = null;
        const tags = {};
        feat.each((f, l) => {
          if (f === 2) {
            const t = l.bytes();
            while (t.pos < t.end) tags[keys[t.varint()]] = values[t.varint()];
          } else if (f === 3) type = l.varint();
          else if (f === 4) geometry = l.bytes();
        });
        return { type, tags, parts: geometry ? readGeometry(geometry, type) : [] };
      }),
    };
  });
  return out;
}

// ---------------------------------------------------------------------------
// Geometrie
// ---------------------------------------------------------------------------
const lon2x = (lon) => ((lon + 180) / 360) * 2 ** ZOOM;
const lat2y = (lat) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** ZOOM;

const area = (p) => {
  let a = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) a += (p[j] - p[i]) * (p[j + 1] + p[i + 1]);
  return a / 2;
};

/** Punkte weglassen, die weniger als `tol` von der Linie abweichen (Douglas-Peucker). */
export function simplify(p, tol) {
  const n = p.length / 2;
  if (n < 3) return p;
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let max = tol * tol;
    let idx = -1;
    const ax = p[a * 2], ay = p[a * 2 + 1];
    const dx = p[b * 2] - ax, dy = p[b * 2 + 1] - ay;
    const len = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const px = p[i * 2] - ax, py = p[i * 2 + 1] - ay;
      const t = len ? Math.max(0, Math.min(1, (px * dx + py * dy) / len)) : 0;
      const d = (px - t * dx) ** 2 + (py - t * dy) ** 2;
      if (d > max) (max = d), (idx = i);
    }
    if (idx > 0) {
      keep[idx] = 1;
      stack.push([a, idx], [idx, b]);
    }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(p[i * 2], p[i * 2 + 1]);
  return out;
}

/** Linie auf ein Rechteck zuschneiden – ergibt null, eine oder mehrere Teillinien. */
function clipLine(p, x0, y0, x1, y1) {
  const out = [];
  let cur = null;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i], ay = p[i + 1];
    const dx = p[i + 2] - ax, dy = p[i + 3] - ay;
    let t0 = 0, t1 = 1, ok = true;
    for (const [d, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]]) {
      if (d === 0) ok &&= q >= 0;
      else if (d < 0) t0 = Math.max(t0, q / d);
      else t1 = Math.min(t1, q / d);
    }
    if (!ok || t0 >= t1) {
      cur = null;
      continue;
    }
    if (!cur || t0 > 0) out.push((cur = [ax + t0 * dx, ay + t0 * dy]));
    cur.push(ax + t1 * dx, ay + t1 * dy);
    if (t1 < 1) cur = null;
  }
  return out;
}

const ROAD_CLASS = { motorway: 1, trunk: 1, primary: 2, secondary: 3, tertiary: 4, minor: 5, service: 6, busway: 5, path: 7, track: 7, rail: 8, transit: 8 };

/**
 * Aus Kacheln wird eine kompakte Stadt: Listen aus Int16-Zahlen in Viertelmetern, relativ zur Mitte (x Ost, y Nord).
 * haus:   [ringe, hoehe_dm, n, x, y, dx, dy, ... n, ...]   (erster Ring aussen, weitere sind Innenhoefe)
 * weg:    [klasse, n, x, y, dx, dy, ...]
 * wasser, gruen: [ringe, n, x, y, dx, dy, ...]
 */
export function buildCity(tiles, centre) {
  const cx = lon2x(centre.lon);
  const cy = lat2y(centre.lat);
  const metres = (40075016.686 * Math.cos((centre.lat * Math.PI) / 180)) / 2 ** ZOOM; // Breite einer Kachel
  const out = { haus: [], weg: [], wasser: [], gruen: [] };
  const count = { haus: 0, weg: 0, wasser: 0, gruen: 0 };
  const limit = RADIUS / UNIT;

  const points = (list, pts) => {
    let px = 0, py = 0;
    for (let i = 0; i < pts.length; i += 2) {
      const x = Math.round(pts[i] / UNIT), y = Math.round(pts[i + 1] / UNIT);
      list.push(x - px, y - py);
      px = x;
      py = y;
    }
  };
  const inside = (p) => {
    let x = 0, y = 0;
    for (let i = 0; i < p.length; i += 2) (x += p[i]), (y += p[i + 1]);
    return Math.hypot(x / (p.length / 2), y / (p.length / 2)) <= RADIUS;
  };

  for (const { x, y, layers } of tiles) {
    const project = (part, extent) => {
      const m = new Array(part.length);
      for (let i = 0; i < part.length; i += 2) {
        m[i] = (x + part[i] / extent - cx) * metres;
        m[i + 1] = -(y + part[i + 1] / extent - cy) * metres;
      }
      return m;
    };
    /** Polygone: neuer Aussenring beginnt, wo sich die Drehrichtung wie beim ersten Ring verhaelt. */
    const polygons = (feature, extent, tol) => {
      const polys = [];
      let sign = 0;
      for (const part of feature.parts) {
        const a = area(part);
        if (!a) continue;
        if (!sign) sign = Math.sign(a);
        const ring = simplify(project(part, extent), tol);
        if (ring.length < 6) continue;
        if (Math.sign(a) === sign) polys.push({ rings: [ring], raw: part });
        else if (polys.length && Math.abs(area(ring)) > 12) polys.at(-1).rings.push(ring);
      }
      return polys;
    };
    const { building, transportation, water, waterway, landcover, landuse, park } = layers;

    for (const f of building?.features || []) {
      if (f.type !== 3 || f.tags.hide_3d) continue;
      for (const p of polygons(f, building.extent, 0.35)) {
        // Haeuser am Kachelrand stehen in beiden Kacheln: nur die Kachel mit der Mitte des Hauses zaehlt
        let mx = 0, my = 0;
        for (let i = 0; i < p.raw.length; i += 2) (mx += p.raw[i]), (my += p.raw[i + 1]);
        mx /= p.raw.length / 2;
        my /= p.raw.length / 2;
        if (mx < 0 || my < 0 || mx >= building.extent || my >= building.extent) continue;
        if (!inside(p.rings[0]) || Math.abs(area(p.rings[0])) < 14) continue;
        const height = Math.min(1600, Math.max(25, Math.round((Number(f.tags.render_height) || 6) * 10)));
        out.haus.push(p.rings.length, height);
        for (const ring of p.rings) {
          out.haus.push(ring.length / 2);
          points(out.haus, ring);
        }
        count.haus++;
      }
    }
    for (const f of transportation?.features || []) {
      const cls = ROAD_CLASS[f.tags.class];
      if (f.type !== 2 || !cls || f.tags.brunnel === 'tunnel' || (cls === 8 && f.tags.service)) continue;
      for (const part of f.parts) {
        for (const piece of clipLine(part, 0, 0, transportation.extent, transportation.extent)) {
          for (const line of clipLine(simplify(project(piece, transportation.extent), 0.6), -RADIUS, -RADIUS, RADIUS, RADIUS)) {
            if (!inside(line) || line.length < 4) continue;
            out.weg.push(cls, line.length / 2);
            points(out.weg, line);
            count.weg++;
          }
        }
      }
    }
    for (const f of waterway?.features || []) {
      if (f.type !== 2 || f.tags.brunnel === 'tunnel') continue;
      for (const part of f.parts) {
        const line = simplify(project(part, waterway.extent), 1);
        if (!inside(line)) continue;
        out.weg.push(f.tags.class === 'river' || f.tags.class === 'canal' ? 9 : 10, line.length / 2);
        points(out.weg, line);
        count.weg++;
      }
    }
    const surfaces = [
      ['wasser', water, () => true],
      ['gruen', park, () => true],
      ['gruen', landcover, (t) => ['grass', 'wood', 'farmland'].includes(t.class)],
      ['gruen', landuse, (t) => ['cemetery', 'pitch', 'stadium', 'playground'].includes(t.class)],
    ];
    for (const [key, layer, keep] of surfaces) {
      for (const f of layer?.features || []) {
        if (f.type !== 3 || !keep(f.tags)) continue;
        for (const p of polygons(f, layer.extent, key === 'wasser' ? 1 : 2)) {
          const near = p.rings[0].some((v, i, r) => i % 2 === 0 && Math.hypot(v, r[i + 1]) <= RADIUS * 1.25);
          if (!near || Math.abs(area(p.rings[0])) < 120) continue;
          out[key].push(p.rings.length);
          for (const ring of p.rings) {
            out[key].push(ring.length / 2);
            points(out[key], ring);
          }
          count[key]++;
        }
      }
    }
  }

  const keys = ['haus', 'weg', 'wasser', 'gruen'];
  const header = { v: VERSION, name: centre.name, lat: centre.lat, lon: centre.lon, radius: RADIUS, unit: UNIT, count, len: Object.fromEntries(keys.map((k) => [k, out[k].length])), limit };
  const head = Buffer.from(JSON.stringify(header));
  const pad = (4 - (head.length % 4)) % 4;
  const start = Buffer.alloc(4);
  start.writeUInt32LE(head.length + pad);
  const body = Int16Array.from(keys.flatMap((k) => out[k]).map((n) => Math.max(-32768, Math.min(32767, n))));
  return Buffer.concat([start, head, Buffer.alloc(pad, 0x20), Buffer.from(body.buffer)]);
}

// ---------------------------------------------------------------------------
// Laden und zwischenspeichern
// ---------------------------------------------------------------------------
const cityDir = () => path.join(config.dataDir, 'stadt');

/** Welcher Ort? Einstellung "Heute frei" -> Ort der Agentur -> haeufigster Ort der Kunden -> Wels. */
export function cityName() {
  const s = getSettings();
  const common = get(`SELECT city FROM clients WHERE city != '' AND id IN ${REAL_CLIENTS} GROUP BY city ORDER BY COUNT(*) DESC LIMIT 1`)?.city;
  return (s.heute_ort || s.agency_city || common || WELS.name).trim();
}

async function centreOf(name) {
  if (name.toLowerCase() === 'wels') return WELS;
  const country = { AT: 'Österreich', DE: 'Deutschland', CH: 'Schweiz' }[getSettings().country] || '';
  const hit = await geocode([name, country].filter(Boolean).join(', '));
  return { lat: hit.lat, lon: hit.lon, name };
}

async function load(url, type) {
  const res = await fetch(url, { headers: { 'User-Agent': config.userAgent }, signal: AbortSignal.timeout(20_000) });
  if (res.status === 404 || res.status === 204) return null; // leere Kachel (z. B. nur Wasser)
  if (!res.ok) throw new Error(`Kartendaten: HTTP ${res.status}`);
  return type === 'json' ? res.json() : Buffer.from(await res.arrayBuffer());
}

export async function downloadCity(centre) {
  const template = (await load(TILEJSON, 'json'))?.tiles?.[0];
  if (!template?.startsWith('https://tiles.openfreemap.org/')) throw new Error('Kartendaten: unerwartete Antwort');
  const metres = (40075016.686 * Math.cos((centre.lat * Math.PI) / 180)) / 2 ** ZOOM;
  const r = RADIUS / metres;
  const cx = lon2x(centre.lon);
  const cy = lat2y(centre.lat);
  const list = [];
  for (let x = Math.floor(cx - r); x <= Math.floor(cx + r); x++) for (let y = Math.floor(cy - r); y <= Math.floor(cy + r); y++) list.push([x, y]);
  const wanted = ['building', 'transportation', 'water', 'waterway', 'landcover', 'landuse', 'park'];
  const tiles = await Promise.all(
    list.map(async ([x, y]) => {
      const buf = await load(template.replace('{z}', ZOOM).replace('{x}', x).replace('{y}', y));
      return { x, y, layers: buf?.length ? readTile(buf, wanted) : {} };
    }),
  );
  return buildCity(tiles, centre);
}

const running = new Map();
const failedAt = new Map();
let memory = null;

function cached(file) {
  if (memory?.file === file) return memory;
  if (!existsSync(file)) return null;
  const data = readFileSync(file);
  memory = { file, data, etag: `"${createHash('sha1').update(data).digest('hex').slice(0, 16)}"`, age: (Date.now() - statSync(file).mtimeMs) / 86_400_000 };
  return memory;
}

/** Mitte einer gespeicherten Stadtdatei (steht im Kopf der Datei). */
function headOf(hit) {
  const data = zlib.gunzipSync(hit.data);
  return JSON.parse(data.subarray(4, 4 + data.readUInt32LE(0)).toString('utf8'));
}

/** Liegt der Ort noch gut im Bild der eigenen Stadt? */
export function inMainCity(place) {
  const hit = cached(path.join(cityDir(), `${slugify(cityName())}-v${VERSION}.bin.gz`));
  const at = hit ? headOf(hit) : cityName().toLowerCase() === 'wels' ? WELS : null;
  if (!at) return false;
  const north = (place.lat - at.lat) * 111_320;
  const east = (place.lon - at.lon) * 111_320 * Math.cos((at.lat * Math.PI) / 180);
  return Math.hypot(north, east) < RADIUS * 0.8;
}

/**
 * Fertige Stadtdatei (gzip). Laedt beim ersten Mal; klappt das nicht, gibt es null und nach 2 Minuten einen neuen Versuch.
 * load: false = nur, was schon da ist. place: { lat, lon, name } = Umgebung eines Betriebs, der ausserhalb der eigenen Stadt liegt.
 */
export async function cityFile({ load = true, place = null } = {}) {
  const other = place && Number.isFinite(place.lat) && Number.isFinite(place.lon) && !inMainCity(place);
  const name = other ? place.name || 'ort' : cityName();
  // Auf rund 700 m gerundet: Betriebe im selben Ort teilen sich eine Datei
  const centre = other ? { lat: Math.round(place.lat * 150) / 150, lon: Math.round(place.lon * 100) / 100, name } : null;
  const prefix = other ? `ort-${slugify(name)}-${centre.lat.toFixed(3)}-${centre.lon.toFixed(2)}-v` : `${slugify(name)}-v`;
  const file = path.join(cityDir(), `${prefix}${VERSION}.bin.gz`);
  const hit = cached(file);
  if (!load || (hit && hit.age < MAX_AGE_DAYS)) return hit;
  if (Date.now() - (failedAt.get(file) || 0) < 120_000) return hit;
  if (!running.has(file)) {
    running.set(file, (async () => {
      try {
        const data = zlib.gzipSync(await downloadCity(centre || (await centreOf(name))), { level: 9 });
        mkdirSync(cityDir(), { recursive: true });
        for (const old of readdirSync(cityDir())) if (old.startsWith(prefix)) rmSync(path.join(cityDir(), old));
        writeFileSync(file, data);
        memory = null;
        return cached(file);
      } catch (err) {
        failedAt.set(file, Date.now());
        console.warn('[stadt]', err.message);
        return hit;
      } finally {
        running.delete(file);
      }
    })());
  }
  return running.get(file);
}
