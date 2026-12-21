// Preisliste, Oeffnungszeiten und Kontaktdaten aus erkanntem Text lesen.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'cockpit-scan-'));
const { minutesIn, parseHours, readScan, toRows, usualMinutes } = await import('../src/services/scan.js');

const services = (text, category = 'friseur') => readScan({ text, category }).services.map((s) => [s.name, s.minutes, s.cents, ...(s.from ? ['ab'] : [])]);

test('Preisliste: uebliche Schreibweisen von Preisen', () => {
  assert.deepEqual(services(`PREISLISTE
Damenhaarschnitt .......... € 45,00
Herrenhaarschnitt   25,-
Bart trimmen 12,50 €
Färben / Tönen\tab 65.-
Strähnen (Folie)  EUR 85
Kinderhaarschnitt bis 10 Jahre     17,–`), [
    ['Damenhaarschnitt', 45, 4500],
    ['Herrenhaarschnitt', 30, 2500],
    ['Bart trimmen', 20, 1250],
    ['Färben / Tönen', 90, 6500, 'ab'],
    ['Strähnen (Folie)', 120, 8500],
    ['Kinderhaarschnitt bis 10 Jahre', 20, 1700],
  ]);
});

test('Preisliste: Gruppen, Grossschreibung, mehrere Preise und Zeilenumbrueche', () => {
  assert.deepEqual(services(`DAMEN
WASCHEN, SCHNEIDEN, FÖHNEN    45,00  52,00  59,00
Haarschnitt    38,00
HERREN
Haarschnitt    24,00
Maschinenschnitt    € 18`), [
    ['Waschen, Schneiden, Föhnen (Damen)', 60, 4500, 'ab'],
    ['Haarschnitt (Damen)', 45, 3800],
    ['Haarschnitt (Herren)', 30, 2400],
    ['Maschinenschnitt (Herren)', 15, 1800],
  ]);
  // Wie auf vielen Websites: Name, Dauer und Preis untereinander
  assert.deepEqual(services(`Damenhaarschnitt
45 Min.
48,00 €
Balayage
2 Std. 30 Min.
ab 180,00 €`), [['Damenhaarschnitt', 45, 4800], ['Balayage', 150, 18000, 'ab']]);
});

test('Preisliste: Dauer unterscheidet gleiche Leistungen, Zahlen im Namen sind keine Preise', () => {
  assert.deepEqual(services(`Klassische Massage 30 Min   38 €
Klassische Massage 60 Min.  € 65,–
Hot-Stone-Massage (75 Minuten)  79,00
10er-Block Massage 25 Min   320,00 €
Reifenwechsel 4 Stück   48,00`, 'massage'), [
    ['Klassische Massage 30 Min', 30, 3800],
    ['Klassische Massage 60 Min', 60, 6500],
    ['Hot-Stone-Massage', 75, 7900],
    ['10er-Block Massage', 25, 32000],
    ['Reifenwechsel 4 Stück', 45, 4800],
  ]);
  // Beschreibung zwischen Name und Preis, Altersgruppen, Jahreszahl
  assert.deepEqual(services(`Gesichtsbehandlung "Basic"
Reinigung, Peeling, Maske, Pflege
60 Minuten € 69
Wimpern färben € 16
Kinder
bis 6 Jahre € 14,00
Stand: Jänner 2026
Eröffnet 2026`, 'kosmetik'), [['Gesichtsbehandlung "Basic"', 60, 6900], ['Wimpern färben', 20, 1600], ['Kinder bis 6 Jahre', 20, 1400]]);
  assert.deepEqual(services('Öffnungszeiten: Di-Fr 9-18 Uhr\nTel. 07242 12345\nRainerstraße 12\n4600 Wels'), []);
  assert.equal(minutesIn('1,5 Std').minutes, 90);
  assert.equal(minutesIn('20-30 min').minutes, 30);
  assert.equal(minutesIn('bis 10 Jahre'), null);
  assert.equal(usualMinutes('Ganz neue Leistung', 'massage'), 60);
});

/** Foto nachstellen: Textstuecke mit Lage, zwei Spalten, leicht schief aufgenommen */
const photo = (rows, { tilt = 0.012, h = 0.02 } = {}) => rows.flatMap((cells, i) => cells.filter((c) => c).map(([text, x, size = 1]) => ({ text, x, y: 0.1 + i * 0.04 + x * tilt, w: text.length * 0.011 * size, h: h * size })));

test('Foto: schiefe Aufnahme, zwei Spalten, Ueberschriften', () => {
  const pieces = photo([
    [['Salon Gruber', 0.3, 2.2]],
    [['DAMEN', 0.05, 1.4], ['HERREN', 0.55, 1.4]],
    [['Schneiden & Föhnen', 0.05], ['45,00', 0.38], ['Haarschnitt', 0.55], ['24,00', 0.88]],
    [['Ansatz färben', 0.05], ['52,00', 0.38], ['Bart', 0.55], ['12,00', 0.88]],
    [['Di - Fr 9:00 - 18:00 Uhr', 0.05]],
    [['Sa 8:00 - 13:00 Uhr', 0.05]],
  ]);
  const shuffled = [...pieces].sort((a, b) => a.text.localeCompare(b.text));
  assert.equal(toRows(shuffled).length, 6);
  const scan = readScan({ pieces: shuffled, category: 'friseur' });
  assert.deepEqual(scan.services.map((s) => [s.name, s.cents]), [['Schneiden & Föhnen', 4500], ['Haarschnitt', 2400], ['Ansatz färben', 5200], ['Bart', 1200]]);
  assert.equal(scan.hours.di, '09:00-18:00');
  assert.equal(scan.hours.sa, '08:00-13:00');
  assert.equal(scan.hours.mo, '');
});

test('Oeffnungszeiten: Bereiche, Pausen, Ruhetag', () => {
  assert.deepEqual(parseHours(['Montag Ruhetag', 'Di, Do 9.00 – 12.00 und 13.00 – 18.00 Uhr', 'Mi & Fr: 9 bis 19 Uhr', 'Samstag 8-13 Uhr']), {
    mo: '', di: '09:00-12:00, 13:00-18:00', mi: '09:00-19:00', do: '09:00-12:00, 13:00-18:00', fr: '09:00-19:00', sa: '08:00-13:00', so: '',
  });
  assert.deepEqual(parseHours(['Montag bis Freitag', '08:30 - 12:00', '14:00 - 18:00', 'Samstag geschlossen']).mo, '08:30-12:00, 14:00-18:00');
  assert.equal(parseHours(['Mo-Fr 9-18 Uhr Sa 9-12 Uhr']).sa, '09:00-12:00');
  // Texterkennung verschluckt den Strich
  assert.deepEqual(Object.values(parseHours(['Do 9:00 12:00 13:00 18:00', 'Sa 8:00 13:00 Uhr'])).filter(Boolean), ['09:00-12:00, 13:00-18:00', '08:00-13:00']);
  assert.equal(parseHours(['Willkommen im Salon', 'Damen und Herren']), null);
});

test('Visitenkarte: Name, Telefon, Adresse, E-Mail, Website', () => {
  const pieces = photo([
    [['Kosmetikstudio Lena', 0.1, 1.8]],
    [['Ihre Schönheit in guten Händen', 0.1, 0.8]],
    [['Dr.-Koss-Straße 3a', 0.1]],
    [['A-4600 Wels', 0.1]],
    [['Tel. +43 7242 / 98 76 54', 0.1]],
    [['studio@kosmetik-lena.at', 0.1]],
    [['www.kosmetik-lena.at', 0.1]],
  ], { tilt: 0 });
  assert.deepEqual(readScan({ pieces }).contact, {
    name: 'Kosmetikstudio Lena', phone: '+43 7242 / 98 76 54', email: 'studio@kosmetik-lena.at', website: 'www.kosmetik-lena.at', street: 'Dr.-Koss-Straße 3a', postcode: '4600', city: 'Wels',
  });
  assert.equal(readScan({ text: 'Damenhaarschnitt 45,00' }).contact, null);
});
