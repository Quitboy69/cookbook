import { config } from '../config.js';
import { run } from '../db.js';

let transporterPromise = null;
let transporterKey = '';

async function transporter() {
  if (!config.smtp.host) return null;
  const smtp = {
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
  };
  // Zugangsdaten im Cockpit geaendert? Dann Verbindung neu aufbauen.
  const key = JSON.stringify(smtp);
  if (key !== transporterKey) {
    transporterKey = key;
    transporterPromise = null;
  }
  if (!transporterPromise) {
    transporterPromise = import('nodemailer')
      .then((m) => (m.default || m).createTransport(smtp))
      .catch(() => {
        console.warn('[mail] Paket "nodemailer" fehlt – bitte "npm install" ausführen. Mails werden nur protokolliert.');
        return null;
      });
  }
  return transporterPromise;
}

export function mailConfigured() {
  return Boolean(config.smtp.host);
}

/**
 * E-Mail senden. Jede Mail landet zusaetzlich im Protokoll (Postausgang),
 * damit du siehst, was rausging – auch ohne SMTP.
 */
export async function sendMail({ to, subject, text, replyTo }) {
  if (!to) return false;
  const t = await transporter();
  if (!t) {
    run('INSERT INTO outbox (recipient, subject, body, status) VALUES (?, ?, ?, ?)', to, subject, text, 'nur protokolliert');
    return false;
  }
  try {
    await t.sendMail({ from: config.smtp.from, to, subject, text, replyTo: replyTo || undefined });
    run('INSERT INTO outbox (recipient, subject, body, status) VALUES (?, ?, ?, ?)', to, subject, text, 'gesendet');
    return true;
  } catch (err) {
    run('INSERT INTO outbox (recipient, subject, body, status, error) VALUES (?, ?, ?, ?, ?)', to, subject, text, 'fehler', String(err.message).slice(0, 300));
    return false;
  }
}

export function telegramConfigured() {
  return Boolean(config.telegram.token && config.telegram.chatId);
}

/** Kurze Nachricht an dich (Telegram), falls eingerichtet. */
export async function notifyAdmin(text) {
  if (!telegramConfigured()) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${config.telegram.token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: config.telegram.chatId, text: text.slice(0, 4000), disable_web_page_preview: true }),
      signal: AbortSignal.timeout(10000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
