// Einlesen: Preisliste, Oeffnungszeiten und Visitenkarten aus einem Foto oder aus kopiertem Text.
import { all, get, insertRow, logEvent, run, updateRow } from '../db.js';
import { WEEKDAY_ORDER, formatDateDE } from '../lib/dates.js';
import { HttpError, int, redirectMsg, sendJson, str } from '../lib/http.js';
import { t } from '../lib/i18n.js';
import { shellCan } from '../lib/shell.js';
import { addNote } from '../services/notes.js';
import { readScan } from '../services/scan.js';
import { readImage } from '../services/shell.js';
import { normalizeHoursText } from '../services/slots.js';

export function registerScan(r) {
  r.post('/admin/einlesen', (ctx) => sendJson(ctx.res, readScan({ text: ctx.body.text, category: str(ctx.body.category, 40) })));
  r.post('/admin/einlesen/bild', photo);
  r.post('/admin/kunden/:id/einlesen', importServices);
  r.post('/admin/leads/:id/notiz', note);
}

const IMAGE = [[0xff, 0xd8, 0xff], [0x89, 0x50, 0x4e, 0x47], [0x47, 0x49, 0x46], [0x49, 0x49, 0x2a], [0x4d, 0x4d, 0x00], [0x25, 0x50, 0x44, 0x46]]; // JPEG, PNG, GIF, TIFF, PDF
const isImage = (b) => IMAGE.some((sign) => sign.every((x, i) => b[i] === x)) || b.toString('latin1', 4, 8) === 'ftyp' || (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP');

async function photo(ctx) {
  if (!shellCan('lesen')) return sendJson(ctx.res, { error: t('Fotos liest das Mac- oder Windows-Programm. Es läuft gerade nicht. Text kannst du immer einfügen.') }, 409);
  if (!ctx.file || !isImage(ctx.file)) return sendJson(ctx.res, { error: t('Diese Datei ist kein Bild.') }, 415);
  try {
    const { pieces, image } = await readImage(ctx.file);
    const found = readScan({ pieces, category: str(ctx.query.get('branche'), 40) });
    sendJson(ctx.res, { ...found, pieces, image });
  } catch (err) {
    sendJson(ctx.res, { error: t('Das Foto konnte nicht gelesen werden.'), detail: err.message }, 502);
  }
}

function hoursFrom(value) {
  if (!value || typeof value !== 'object') return null;
  const out = {};
  for (const k of WEEKDAY_ORDER) {
    const text = normalizeHoursText(str(value[k], 80));
    if (text === null) throw new HttpError(400, 'Bitte so eintragen: 09:00-12:00, 13:00-18:00');
    out[k] = text;
  }
  return out;
}

/** Eingelesene Leistungen beim Kunden eintragen. Ersetzen loescht nur, was noch nie gebucht wurde. */
function importServices(ctx) {
  const c = get('SELECT id, name FROM clients WHERE id = ?', int(ctx.params.id));
  if (!c) return sendJson(ctx.res, { error: t('Kunde nicht gefunden') }, 404);
  const list = (Array.isArray(ctx.body.services) ? ctx.body.services : []).slice(0, 60).map((s) => ({
    name: str(s?.name, 120), duration_min: int(s?.minutes, 30, { min: 5, max: 600 }), price_cents: s?.cents === null || s?.cents === undefined || s.cents === '' ? null : int(s.cents, 0, { min: 0, max: 10_000_000 }),
  })).filter((s) => s.name);
  const hours = hoursFrom(ctx.body.hours);
  if (!list.length && !hours) return sendJson(ctx.res, { error: t('Es ist nichts ausgewählt.') }, 400);
  if (list.length && ctx.body.replace) {
    for (const { id } of all('SELECT id FROM services WHERE client_id = ?', c.id)) {
      const used = get('SELECT EXISTS (SELECT 1 FROM bookings WHERE service_id = ?1) OR EXISTS (SELECT 1 FROM waitlist WHERE service_id = ?1) AS n', id).n;
      run(used ? 'UPDATE services SET active = 0 WHERE id = ?' : 'DELETE FROM services WHERE id = ?', id);
    }
  }
  let sort = get('SELECT COALESCE(MAX(sort), 0) AS n FROM services WHERE client_id = ?', c.id).n;
  for (const s of list) insertRow('services', { client_id: c.id, ...s, description: '', sort: ++sort });
  if (hours) updateRow('clients', c.id, { opening_hours_json: JSON.stringify(hours) }, ['opening_hours_json']);
  logEvent('kunden', `${list.length} Leistungen eingelesen`, { clientId: c.id });
  const done = [list.length ? t`${list.length} Leistungen eingetragen` : '', hours ? t('Öffnungszeiten übernommen') : ''].filter(Boolean).join(', ');
  sendJson(ctx.res, { ok: true, url: `/admin/kunden/${c.id}?ok=${encodeURIComponent(done)}#leistungen` });
}

async function note(ctx) {
  const id = int(ctx.params.id);
  const saved = await addNote(id, str(ctx.body.text, 4000));
  if (!saved) return redirectMsg(ctx.res, `/admin/leads/${id}#notiz`, 'Bitte zuerst etwas schreiben oder sprechen.', 'err');
  redirectMsg(ctx.res, `/admin/leads/${id}#notiz`, saved.date ? t`Notiz gespeichert. Wiedervorlage am ${formatDateDE(saved.date, { weekday: true })}.` : t('Notiz gespeichert.'));
}
