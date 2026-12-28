// Woher ein Termin oder eine Anfrage kam (fuer Anzeigen im Cockpit)
import { labels } from './i18n.js';

const SOURCES = labels({
  admin: 'im Cockpit eingetragen', betrieb: 'vom Betrieb (Kunden-App)', widget: 'Online (Chat-Assistent)', seite: 'Online (Buchungsseite)', website: 'Online (Website)', api: 'Online (Schnittstelle)', webhook: 'Webhook',
  retter: 'Lücken-Retter (Warteliste)', blitz: 'Lücken-Retter (Blitz-Termin)', heute: 'Online (Heute frei)', kombi: 'Online (Kombi-Termin)', show: 'Live-Vorführung', formular: 'Kontaktformular',
});
export const sourceLabel = (source) => SOURCES[source] || source || '–';
/** Wer einen Termin abgesagt hat */
export const CANCELLED_BY = labels({ kunde: 'Kundschaft', betrieb: 'Betrieb', admin: 'Cockpit' });
