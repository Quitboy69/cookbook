// Erstellt die Datei .env mit einem sicheren Admin-Passwort und Session-Schluessel.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(root, '.env');

if (existsSync(envFile)) {
  console.log('\n  .env existiert bereits – nichts geändert.');
  console.log('  Passwort ändern: in .env die Zeile ADMIN_PASSWORD=... anpassen und neu starten.\n');
  process.exit(0);
}

const password = randomBytes(12).toString('base64url');
const secret = randomBytes(32).toString('hex');
let template = readFileSync(path.join(root, '.env.example'), 'utf8');
template = template.replace(/^ADMIN_PASSWORD=.*$/m, `ADMIN_PASSWORD=${password}`).replace(/^SESSION_SECRET=.*$/m, `SESSION_SECRET=${secret}`);
writeFileSync(envFile, template, { mode: 0o600 });

console.log(`
  ✔ .env wurde erstellt.

  Dein Admin-Passwort:  ${password}
  (Gut aufheben! Steht auch in der Datei .env)

  Starten mit:  npm start
  Dann öffnen:  http://localhost:3000/admin
`);
