// Aufgaben & Tickets (IT-Service, Website-Aenderungen, Social Media, Automationen).
import { all, get, insertRow, logEvent } from '../db.js';
import { addDays, today } from '../lib/dates.js';
import { labels } from '../lib/i18n.js';

export const TASK_STATUS = labels({ offen: 'Offen', in_arbeit: 'In Arbeit', erledigt: 'Erledigt' });
export const TASK_PRIORITY = labels({ hoch: 'Hoch', normal: 'Normal', niedrig: 'Niedrig' });
export const TASK_AREAS = labels({ it: 'IT-Service', website: 'Website', social: 'Social Media', automation: 'Automatisierung', buchung: 'Buchungsbot', vertrieb: 'Vertrieb', gruendung: 'Gründung', allgemein: 'Allgemein' });

/** Checklisten-Vorlagen fuer typische Auftraege. */
export const TASK_TEMPLATES = labels({
  it: {
    label: 'IT-Einrichtung (Kleinbetrieb)',
    area: 'it',
    items: [
      'Microsoft 365 / Google Workspace: Konten & Lizenzen anlegen',
      'E-Mail-Postfächer und Domain (MX, SPF, DKIM) einrichten',
      'Cloud-Speicher (OneDrive/SharePoint) mit Ordnerstruktur',
      'Computer einrichten: Updates, Virenschutz, Software',
      'Backup-Lösung einrichten und Wiederherstellung testen',
      'WLAN/Netzwerk prüfen, Gäste-WLAN trennen',
      'Zugangsdaten sicher übergeben (Passwort-Manager)',
    ],
  },
  website: {
    label: 'Website-Projekt',
    area: 'website',
    items: [
      'Texte, Logo, Fotos vom Kunden einsammeln',
      'Leistungen & Preise eintragen',
      'Impressum & Datenschutz vom Kunden prüfen lassen',
      'Google-Unternehmensprofil verknüpfen',
      'Domain verbinden und Website freischalten',
      'SEO-Check: Titel, Beschreibung, Ladezeit',
    ],
  },
  social: {
    label: 'Social-Media-Start',
    area: 'social',
    items: ['Zugänge zu Instagram/TikTok/Facebook einholen', 'Profil optimieren (Bio, Link, Highlights)', 'Redaktionsplan für den ersten Monat', 'Shooting-Termin vereinbaren', 'Erste 3 Beiträge veröffentlichen'],
  },
  automation: {
    label: 'Anfragen-Automation',
    area: 'automation',
    items: ['Kontaktformular auf Kunden-Website einbinden', 'Benachrichtigungs-E-Mail des Betriebs eintragen', 'Testanfrage senden und Antwortvorschlag prüfen', 'Kunden einweisen (5 Minuten)'],
  },
  wartung: {
    label: 'Monatliche Wartung',
    area: 'it',
    items: ['Backups kontrollieren', 'Updates einspielen', 'Website & Buchung testen', 'Kurzbericht an Kunden'],
  },
  gruendung: {
    label: 'Gründung in Österreich (Reihenfolge laut Plan)',
    area: 'gruendung',
    agency: true,
    // [Titel, Details] – Zahlen: Stand 2026, jedes Jahr beim WKO-Gründerservice / USP / SVS nachprüfen
    items: [
      'Kostenloses Beratungsgespräch beim WKO-Gründerservice vereinbaren',
      ['Rechtsform klären: Einzelunternehmen, OG oder GmbH', 'OG: alle Gesellschafter haften unbeschränkt mit ihrem Privatvermögen. GmbH: mind. 10.000 € Stammkapital, Notar und Firmenbuch.'],
      ['Schriftlicher Vertrag unter Partnern', 'Anteile, Gewinnverteilung, Investitionen, Aufgaben, Ausstieg, Entscheidungen – vor dem ersten Kunden.'],
      ['Gewerbe anmelden (freies Gewerbe)', 'Wortlaut: „Dienstleistungen in der automatischen Datenverarbeitung und Informationstechnik“. Online über GISA (ID Austria) oder WKO; mit NeuföG-Bestätigung gebührenfrei.'],
      ['Beim Finanzamt melden (innerhalb eines Monats)', 'Fragebogen über FinanzOnline/USP. Kleinunternehmerregelung: bis 55.000 € brutto Jahresumsatz keine Umsatzsteuer (Stand 2026, 10 % Toleranz).'],
      ['SVS-Pflichtversicherung klären', 'Mit Gewerbeschein ab Tag 1 kranken-, pensions- und unfallversichert. Ausnahme nur auf Antrag (Stand 2026: Umsatz ≤ 55.000 €, Einkünfte ≤ 6.613,20 €). Rücklagen für Nachzahlungen bilden.'],
      'Geschäftskonto eröffnen',
      'Impressum, Datenschutz und AGB für die eigene Agentur-Website erstellen',
    ],
  },
  startplan: {
    label: '30-Tage-Startplan',
    area: 'vertrieb',
    agency: true,
    days: [3, 7, 7, 10, 14, 14, 17, 21, 21, 24, 28, 30],
    items: [
      'Woche 1: Cockpit einrichten (Agenturdaten, Leistungen & Preise prüfen)',
      'Woche 1: 3 Beispielprojekte bauen (Demo-Websites für Friseur, Restaurant, Handwerker)',
      'Woche 1: Agentur-Landingpage freischalten und Gratis-Website-Check testen',
      'Woche 2: 2 Website-Pakete und 1 Automatisierungspaket festlegen (Leistungen → Angebote)',
      'Woche 2: Angebotsvorlage und Gesprächsleitfaden vorbereiten',
      'Woche 2: Google-Unternehmensprofil und Instagram der Agentur anlegen',
      'Woche 3: 100 Unternehmen in der Umgebung mit der Lead-Suche finden',
      'Woche 3: Schwache Websites / fehlende Online-Buchung markieren und Verbesserungsvorschläge erstellen',
      'Woche 3: Betriebe telefonisch oder persönlich ansprechen (Report + Demo-Website zeigen)',
      'Woche 4: Demos und Probezeiten starten',
      'Woche 4: Angebote nachfassen',
      'Ziel: 3 zahlende Kunden',
    ],
  },
});

export function createTask({ clientId = null, area = 'allgemein', title, details = '', dueDate = null, priority = 'normal', assignee = null }) {
  return insertRow('tasks', {
    client_id: clientId,
    area: TASK_AREAS[area] ? area : 'allgemein',
    title: String(title).slice(0, 200),
    details,
    due_date: dueDate,
    priority: TASK_PRIORITY[priority] ? priority : 'normal',
    assignee: assignee || null,
  });
}

export function applyTemplate(templateKey, clientId, dueDate = null, { assignee = null } = {}) {
  const t = TASK_TEMPLATES[templateKey];
  if (!t) throw new Error('Vorlage unbekannt');
  if (t.agency) clientId = null;
  t.items.forEach((item, i) => {
    const [title, details = ''] = Array.isArray(item) ? item : [item];
    const due = t.days ? addDays(today(), t.days[i] ?? 30) : dueDate;
    createTask({ clientId, area: t.area, title, details, dueDate: due, assignee });
  });
  const c = clientId ? get('SELECT name FROM clients WHERE id = ?', clientId) : null;
  logEvent('aufgabe', c ? `Checkliste „${t.label}“ für ${c.name} angelegt` : `Checkliste „${t.label}“ angelegt`, { clientId });
  return t.items.length;
}

export function listTasks({ clientId = null, status = 'offen-in_arbeit', area = '', assignee = '' } = {}) {
  const where = [];
  const params = [];
  if (assignee) {
    where.push('t.assignee = ?');
    params.push(assignee);
  }
  if (clientId) {
    where.push('t.client_id = ?');
    params.push(clientId);
  }
  if (status === 'offen-in_arbeit') where.push("t.status != 'erledigt'");
  else if (status) {
    where.push('t.status = ?');
    params.push(status);
  }
  if (area) {
    where.push('t.area = ?');
    params.push(area);
  }
  return all(
    `SELECT t.*, c.name AS client_name FROM tasks t LEFT JOIN clients c ON c.id = t.client_id
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY t.status = 'erledigt', t.priority = 'hoch' DESC, t.due_date IS NULL, t.due_date, t.id LIMIT 500`,
    ...params,
  );
}

export function dueTasks(todayStr) {
  return all(
    `SELECT t.*, c.name AS client_name FROM tasks t LEFT JOIN clients c ON c.id = t.client_id
     WHERE t.status != 'erledigt' AND t.due_date IS NOT NULL AND t.due_date <= ? ORDER BY t.due_date LIMIT 20`,
    todayStr,
  );
}
