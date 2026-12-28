import { config } from '../config.js';
import { get, insertRow, logEvent } from '../db.js';
import { labels } from '../lib/i18n.js';

/**
 * Branchen fuer die Lead-Suche. Datenquelle: OpenStreetMap (kostenlos, ODbL-Lizenz).
 * `tags` = OpenStreetMap-Merkmale (Overpass + Nominatim).
 */
export const CATEGORIES = labels({
  friseur: { label: 'Friseur / Barbier', tags: [['shop', 'hairdresser']] },
  kosmetik: { label: 'Kosmetikstudio', tags: [['shop', 'beauty']] },
  nagelstudio: { label: 'Nagelstudio', tags: [['shop', 'beauty']], extra: '["beauty"~"nails"]', match: (t, name) => /nail/i.test(t.beauty || '') || /nail|nägel|nagel/i.test(name) },
  massage: { label: 'Massage', tags: [['shop', 'massage']] },
  tattoo: { label: 'Tattoo & Piercing', tags: [['shop', 'tattoo']] },
  physio: { label: 'Physiotherapie', tags: [['healthcare', 'physiotherapist'], ['amenity', 'physiotherapist']] },
  hundesalon: { label: 'Hundesalon', tags: [['shop', 'pet_grooming']] },
  werkstatt: { label: 'Kfz-Werkstatt', tags: [['shop', 'car_repair']] },
  fahrschule: { label: 'Fahrschule', tags: [['amenity', 'driving_school']] },
  fitness: { label: 'Fitness / Personal Training', tags: [['leisure', 'fitness_centre']] },
  fotograf: { label: 'Fotograf', tags: [['craft', 'photographer'], ['shop', 'photo']] },
  tierarzt: { label: 'Tierarzt', tags: [['amenity', 'veterinary']] },
  restaurant: { label: 'Restaurant (Tischreservierung)', tags: [['amenity', 'restaurant']] },
  elektriker: { label: 'Elektriker', tags: [['craft', 'electrician']] },
  installateur: { label: 'Installateur / Sanitär & Heizung', tags: [['craft', 'plumber'], ['craft', 'hvac']] },
  reinigung: { label: 'Reinigungsunternehmen', tags: [['craft', 'cleaning'], ['shop', 'dry_cleaning']] },
  handwerk: { label: 'Handwerksbetrieb (Tischler, Maler, Dachdecker, Fliesenleger)', tags: [['craft', 'carpenter'], ['craft', 'painter'], ['craft', 'roofer'], ['craft', 'tiler']] },
  autohaus: { label: 'Autohaus', tags: [['shop', 'car']] },
});

const geocodeCache = new Map();

export async function geocode(place) {
  const key = place.trim().toLowerCase();
  if (geocodeCache.has(key)) return geocodeCache.get(key);
  const url = `${config.nominatimUrl}/search?format=json&limit=1&addressdetails=0&q=${encodeURIComponent(place)}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': config.userAgent, 'Accept-Language': 'de' },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Ort konnte nicht gefunden werden (HTTP ${res.status})`);
  const data = await res.json();
  if (!data.length) throw new Error(`Ort "${place}" nicht gefunden`);
  const result = { lat: Number(data[0].lat), lon: Number(data[0].lon), name: data[0].display_name };
  geocodeCache.set(key, result);
  return result;
}

export function buildOverpassQuery(categoryKey, lat, lon, radiusMeters) {
  const cat = CATEGORIES[categoryKey];
  if (!cat) throw new Error('Unbekannte Branche');
  const parts = cat.tags.map(([k, v]) => `  nwr["${k}"="${v}"]${cat.extra || ''}["name"](around:${Math.round(radiusMeters)},${lat},${lon});`).join('\n');
  return `[out:json][timeout:60];\n(\n${parts}\n);\nout center tags;`;
}

async function overpass(query) {
  let lastError;
  for (const url of config.overpassUrls) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'User-Agent': config.userAgent, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(query),
        signal: AbortSignal.timeout(70000),
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (!text.trim().startsWith('{')) {
        const msg = text.replace(/<[^>]+>/g, ' ').match(/(runtime error|Error)[^.]*\.?/i);
        throw new Error(msg ? msg[0].slice(0, 100) : 'unerwartete Antwort');
      }
      const data = JSON.parse(text);
      if (!data.elements?.length && /error/i.test(data.remark || '')) throw new Error(data.remark.slice(0, 100));
      return data;
    } catch (err) {
      lastError = err;
    }
  }
  throw new Error(`Overpass nicht erreichbar (${lastError?.message || 'unbekannt'})`);
}

function cleanUrl(u) {
  if (!u) return '';
  let s = String(u).trim().split(/[;\s]/)[0];
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  try {
    return new URL(s).toString();
  } catch {
    return '';
  }
}

/** OSM-Element -> Lead-Daten */
export function elementToLead(el, categoryKey) {
  const t = el.tags || {};
  const street = [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' ');
  const insta = t['contact:instagram'] || '';
  return {
    source: 'osm',
    source_ref: `osm:${el.type}/${el.id}`,
    name: t.name,
    category: categoryKey,
    street,
    postcode: t['addr:postcode'] || '',
    city: t['addr:city'] || t['addr:place'] || '',
    phone: (t.phone || t['contact:phone'] || t['contact:mobile'] || '').split(';')[0].trim(),
    email: (t.email || t['contact:email'] || '').split(';')[0].trim(),
    website: cleanUrl(t.website || t['contact:website'] || t.url),
    instagram: insta,
    lat: el.lat ?? el.center?.lat ?? null,
    lon: el.lon ?? el.center?.lon ?? null,
    opening_hours: t.opening_hours || '',
  };
}

/** Erste grobe Einschaetzung, bevor die Website analysiert wurde. */
export function initialLeadScore(lead) {
  let score = lead.website ? 50 : 75; // ohne Website = groesster Bedarf
  if (lead.phone) score += 5;
  if (lead.email) score += 5;
  return Math.min(100, score);
}

/** Ausweich-Datenquelle: Nominatim-Suche mit OSM-Tag (max. 3 Seiten à 40 Treffer). */
async function nominatimSearch(categoryKey, lat, lon, radiusMeters) {
  const cat = CATEGORIES[categoryKey];
  const dLat = radiusMeters / 111_000;
  const dLon = radiusMeters / (111_000 * Math.cos((lat * Math.PI) / 180));
  const viewbox = [lon - dLon, lat + dLat, lon + dLon, lat - dLat].map((n) => n.toFixed(5)).join(',');
  const out = [];
  for (const [k, v] of cat.tags) {
    const exclude = [];
    for (let page = 0; page < 3; page++) {
      const params = new URLSearchParams({
        format: 'jsonv2', limit: '40', extratags: '1', addressdetails: '1', bounded: '1', viewbox, q: `[${k}=${v}]`,
      });
      if (exclude.length) params.set('exclude_place_ids', exclude.join(','));
      const res = await fetch(`${config.nominatimUrl}/search?${params}`, {
        headers: { 'User-Agent': config.userAgent, 'Accept-Language': 'de' },
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
      const rows = await res.json();
      for (const r of rows) {
        exclude.push(r.place_id);
        out.push({
          type: r.osm_type,
          id: r.osm_id,
          lat: Number(r.lat),
          lon: Number(r.lon),
          tags: {
            ...(r.extratags || {}),
            name: r.name || r.namedetails?.name,
            'addr:street': r.address?.road,
            'addr:housenumber': r.address?.house_number,
            'addr:postcode': r.address?.postcode,
            'addr:city': r.address?.city || r.address?.town || r.address?.village || r.address?.municipality,
          },
        });
      }
      if (rows.length < 40) break;
      await new Promise((r) => setTimeout(r, 1100)); // Nominatim-Regel: max. 1 Anfrage pro Sekunde
    }
  }
  return { elements: out };
}

function distanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const a = Math.sin(toRad(lat2 - lat1) / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(toRad(lon2 - lon1) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/**
 * Sucht Firmen und speichert neue als Leads. Bereits bekannte werden uebersprungen.
 * Quelle: Overpass (vollstaendiger); faellt dieser Dienst aus, automatisch Nominatim.
 */
export async function findAndImportLeads({ place, categoryKey, radiusKm = 5 }) {
  const cat = CATEGORIES[categoryKey];
  if (!cat) throw new Error('Unbekannte Branche');
  const loc = await geocode(place);
  const radius = Math.min(50, Math.max(0.5, radiusKm)) * 1000;
  let data;
  let source = 'Overpass';
  try {
    data = await overpass(buildOverpassQuery(categoryKey, loc.lat, loc.lon, radius));
  } catch (err) {
    source = 'Nominatim';
    try {
      data = await nominatimSearch(categoryKey, loc.lat, loc.lon, radius);
    } catch (err2) {
      throw new Error(`OpenStreetMap-Suche fehlgeschlagen (${err.message}; ${err2.message}). Bitte später erneut versuchen.`);
    }
  }
  let imported = 0;
  let known = 0;
  let total = 0;
  const seen = new Set();
  for (const el of data.elements || []) {
    const lead = elementToLead(el, categoryKey);
    if (!lead.name || seen.has(lead.source_ref)) continue;
    seen.add(lead.source_ref);
    if (cat.match && !cat.match(el.tags || {}, lead.name)) continue;
    if (lead.lat && distanceMeters(loc.lat, loc.lon, lead.lat, lead.lon) > radius * 1.05) continue;
    total++;
    if (get('SELECT id FROM leads WHERE source_ref = ?', lead.source_ref)) {
      known++;
      continue;
    }
    if (!lead.city) lead.city = place.split(',')[0].trim();
    insertRow('leads', { ...lead, lead_score: initialLeadScore(lead), status: 'neu' });
    imported++;
  }
  logEvent('leads', `Suche "${cat.label}" in ${place} (${radiusKm} km, ${source}): ${imported} neu, ${known} bereits bekannt`);
  return { imported, known, total, source, location: loc.name };
}
