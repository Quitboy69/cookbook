// Daten fuer den Selbsttest auf GitHub: die Beispiel-Daten, dazu ein Passwort und Termine von heute.
//   DATA_DIR=<Ordner> node mac/testdaten.mjs
import { get, insertRow } from '../src/db.js';
import { setAdminPassword } from '../src/lib/auth.js';
import { nowInTz } from '../src/lib/dates.js';

setAdminPassword(process.env.TESTPASSWORT || 'nur-fuer-den-test');
await import('../scripts/demo-data.js');
const client = get("SELECT * FROM clients WHERE name = 'Beispiel Salon Schnittpunkt'");
const service = get('SELECT * FROM services WHERE client_id = ? ORDER BY sort LIMIT 1', client.id);
const { date } = nowInTz(client.timezone);
['00:10', '08:00', '09:30', '11:00', '13:00', '14:30', '16:00', '23:30'].forEach((start, i) => insertRow('bookings', {
  client_id: client.id, service_id: service.id, service_name: service.name, date, start, end: `${start.slice(0, 3)}${start.endsWith('30') ? '55' : '40'}`,
  customer_name: `Beispiel ${i + 1}`, customer_phone: '0660 0000000', source: 'admin', cancel_token: `test-${i}`, price_cents: service.price_cents,
}));
console.log(`Testdaten: ${client.name}, 8 Termine am ${date}`);
