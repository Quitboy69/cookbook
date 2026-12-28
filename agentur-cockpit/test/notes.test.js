// Gespraechsnotizen: Zeitangaben verstehen, Wiedervorlage setzen, mit und ohne KI.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'cockpit-notiz-'));
const { addNote, dateIn, followUp } = await import('../src/services/notes.js');
const { setLocalAI } = await import('../src/services/ai.js');
const { get, insertRow } = await import('../src/db.js');

const MONDAY = '2026-12-21';

test('Zeitangaben in gesprochener Sprache', () => {
  const cases = {
    'morgen anrufen': '2026-12-22',
    'übermorgen am Vormittag': '2026-12-23',
    'heute Morgen war niemand da': null,
    'am Dienstag': '2026-12-22',
    'nächsten Montag': '2026-12-28',
    'nächste Woche': '2026-12-28',
    'nächste Woche Mittwoch': '2026-12-30',
    'Freitag in einer Woche': '2027-01-01',
    'in drei Tagen': '2026-12-24',
    'in 2 Wochen': '2027-01-04',
    'in einem Monat': '2027-01-21',
    'nächsten Monat': '2027-01-01',
    'am 5. Jänner': '2027-01-05',
    'am 5. Januar 2027 um 9 Uhr': '2027-01-05',
    'am 7.1. vorbeikommen': '2027-01-07',
    'am 24.12.2026': '2026-12-24',
    'Anfang Februar': '2027-02-01',
    'Mitte März': '2027-03-15',
    'Ende Februar': '2027-02-28',
    'nach den Feiertagen': '2026-12-27',
    'nach Neujahr': '2027-01-07',
    'am 31.2. geht nicht': null,
    'kostet 4.5 Prozent': null,
    'gar keine Angabe': null,
  };
  for (const [text, date] of Object.entries(cases)) assert.equal(dateIn(text, MONDAY), date, text);
});

test('Wiedervorlage nur, wenn es wirklich um den nächsten Kontakt geht', () => {
  assert.equal(followUp('Frau Huber war nett. Dienstag ist Ruhetag. Ich soll mich nächste Woche Donnerstag wieder melden.', MONDAY), '2026-12-31');
  assert.equal(followUp('Der Salon hat am Montag geschlossen. Interesse an der Online-Buchung.', MONDAY), null);
  assert.equal(followUp('Seit 5. Jänner arbeitet dort eine neue Kollegin, Termin gibt es nur am Telefon.', MONDAY), null);
  assert.equal(followUp('Bitte Angebot schicken, in zwei Wochen nachfragen.', MONDAY), '2027-01-04');
});

test('Notiz speichern: ohne KI unverändert, mit KI als Stichpunkte, bei Störung geht nichts verloren', async () => {
  const id = insertRow('leads', { source: 'manuell', name: 'Friseur Huber', notes: 'Alt' });
  const long = 'War heute bei Friseur Huber, Frau Huber ist die Chefin, sie schreibt die Termine noch in ein Buch und soll am 7.1. ein Angebot bekommen.';
  assert.deepEqual(await addNote(id, long, MONDAY), { text: long, date: '2027-01-07' });
  let lead = get('SELECT * FROM leads WHERE id = ?', id);
  assert.equal(lead.notes, `21.12.2026\n${long}\n\nAlt`);
  assert.deepEqual([lead.next_action_at, lead.status], ['2027-01-07', 'kontaktiert']);

  let asked = null;
  setLocalAI({ name: 'Test-KI', ask: async (r) => { asked = r; return { text: 'Hier:\n* Chefin: Frau Huber\n• Termine im Buch' }; } });
  await addNote(id, long, MONDAY);
  lead = get('SELECT * FROM leads WHERE id = ?', id);
  assert.match(asked.system, /Erfinde nichts/);
  assert.match(lead.notes, /^21\.12\.2026\n- Hier:\n- Chefin: Frau Huber\n- Termine im Buch\n\n/);

  setLocalAI({ name: 'Test-KI', ask: async () => { throw new Error('gerade nicht'); } });
  assert.equal((await addNote(id, long, MONDAY)).text, long);
  setLocalAI(null);
  assert.equal(await addNote(id, '   ', MONDAY), null);
  assert.equal(await addNote(99999, long, MONDAY), null);
});
