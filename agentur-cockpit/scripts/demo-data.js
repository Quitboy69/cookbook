// Legt Beispiel-Daten an, damit du das Cockpit ausprobieren kannst.
// Alles ist klar als "Beispiel" markiert und kann danach geloescht werden.
import { get, insertRow, run } from '../src/db.js';
import { addDays, today } from '../src/lib/dates.js';
import { recordPayment } from '../src/services/billing.js';
import { createBooking } from '../src/services/bookings.js';
import { createClient } from '../src/services/clients.js';
import { analyzeHtml, buildFindings, computeLeadScore, scoreFindings } from '../src/services/analyzer.js';
import { saveSettings } from '../src/settings.js';

if (get("SELECT id FROM clients WHERE name LIKE 'Beispiel%'")) {
  console.log('Beispiel-Daten existieren bereits.');
  process.exit(0);
}

saveSettings({ agency_name: 'Meine KI-Agentur', owner_name: 'Max Muster', agency_city: 'Musterstadt' });

// Leads (fiktiv)
const oldSite = `<html><head><title>Salon Muster</title><link href="https://fonts.googleapis.com/css?family=Roboto" rel="stylesheet"></head>
<body><h1>Willkommen</h1><p>Termine nur telefonisch: 0123 456789</p><p>© 2017 Salon Muster</p></body></html>`;
const a = { inputUrl: 'http://beispiel-salon.invalid', hasWebsite: true, ...analyzeHtml(oldSite, { url: 'http://beispiel-salon.invalid', responseMs: 4200, bytes: 180000 }) };
a.findings = buildFindings(a);
a.webScore = scoreFindings(a.findings);
const leads = [
  { name: 'Beispiel Friseur Haarscharf', city: 'Musterstadt', street: 'Hauptstraße 1', phone: '0123 456789', website: 'http://beispiel-salon.invalid', analysis: a },
  { name: 'Beispiel Barbershop Klinge', city: 'Musterstadt', street: 'Bahnhofstraße 12', phone: '0123 111222', website: '', analysis: null },
  { name: 'Beispiel Nagelstudio Glanz', city: 'Musterstadt', street: 'Ringweg 3', phone: '', website: '', analysis: null },
];
for (const l of leads) {
  const analysis = l.analysis || { hasWebsite: false, reachable: false, booking: { detected: false }, findings: buildFindings({ hasWebsite: false, booking: { detected: false } }), webScore: 0 };
  insertRow('leads', {
    source: 'manuell', name: l.name, category: 'friseur', city: l.city, street: l.street, phone: l.phone, website: l.website,
    status: 'analysiert', has_booking: 0, web_score: analysis.hasWebsite ? analysis.webScore : null,
    lead_score: computeLeadScore(l, analysis), analysis_json: JSON.stringify({ ...analysis, analyzedAt: new Date().toISOString() }),
    analyzed_at: new Date().toISOString().slice(0, 19).replace('T', ' '),
  });
}

// Kunde mit Abo, Leistungen und Terminen
const id = createClient({ name: 'Beispiel Salon Schnittpunkt', category: 'friseur', phone: '0123 987654', email: '', street: 'Marktplatz 5', postcode: '12345', city: 'Musterstadt' });
run("UPDATE clients SET about = 'Ihr Friseur im Herzen von Musterstadt – seit 2010.', faq = 'Parken: Kostenlose Parkplätze im Hinterhof.\n\nZahlung: Bar und EC-Karte.\n\nAbsagen: Bitte bis 24 Stunden vorher.', opening_hours_json = ? WHERE id = ?",
  JSON.stringify({ mo: '', di: '09:00-18:00', mi: '09:00-18:00', do: '09:00-20:00', fr: '09:00-18:00', sa: '08:00-14:00', so: '' }), id);
recordPayment(id, { months: 1, method: 'ueberweisung' });
const client = get('SELECT * FROM clients WHERE id = ?', id);
const services = [get('SELECT * FROM services WHERE client_id = ? ORDER BY sort LIMIT 1', id), get('SELECT * FROM services WHERE client_id = ? ORDER BY sort LIMIT 1 OFFSET 1', id)];
const names = ['Anna Beispiel', 'Ben Muster', 'Clara Test'];
let n = 0;
for (let d = 1; d <= 7 && n < 3; d++) {
  const date = addDays(today(client.timezone), d);
  try {
    createBooking(client, { service_id: services[n % 2].id, date, start: '10:00', customer_name: names[n], customer_phone: '0170 0000000' }, { source: 'admin' });
    n++;
  } catch {
    /* Tag geschlossen */
  }
}
createClient({ name: 'Beispiel Kosmetik Zartgefühl', category: 'kosmetik', phone: '0123 555666', city: 'Musterstadt' });
insertRow('events', { type: 'info', message: 'Beispiel-Daten angelegt' });
console.log('✔ Beispiel-Daten angelegt. Starte mit "npm start" und öffne /admin');
