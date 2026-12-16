# Startplan: KI-Buchungsassistenten für lokale Betriebe – ohne Startkapital

Viele Businesspläne rechnen mit 3.000–4.000 € Startkapital. Dieser Plan kommt mit **0 €** aus. Realistisch sind **unter 50 €** bis zum ersten zahlenden Kunden. Ab dann finanziert sich alles aus den Monatsabos.

## 1. Wo das Startkapital normalerweise hinfließt – und die Alternative

| Typischer Posten | Übliche Planung | Hier |
|---|---|---|
| Software entwickeln lassen / SaaS-Tools | 1.000–2.500 € | **0 €**: Agentur-Cockpit (diese Software) |
| Buchungs- und Chatbot-Plattform (Abo) | 50–200 €/Monat | **0 €**: eigener Assistent, keine Lizenzkosten pro Kunde |
| Hosting | 20–50 €/Monat | **0 €** (Oracle Free / eigener PC), später ca. 5 €/Monat |
| KI-API | 20–100 €/Monat | **0 €**: Gemini-Gratis-Kontingent, Buchung läuft ohne KI |
| Website & Logo für die Agentur | 500–1.500 € | **0 €**: Der Website-Check und die Demo sind deine Visitenkarte |
| Werbung (Google/Meta Ads) | 500–1.000 € | **0 €**: persönlicher Besuch mit ausgedrucktem Website-Check |
| Domain, Druck, Gewerbe | – | **ca. 10–50 €**, je nach Land |

## 2. Angebot & Preise (Vorschlag)

| Paket | Preis | Inhalt |
|---|---|---|
| **Starter** | 39–49 €/Monat | Buchungsseite + Chat-Assistent + Kalender-Abo + E-Mail-Erinnerungen |
| **Plus** | 69–79 €/Monat | Starter + Pflege der Infos (Preise, Urlaub) + monatlicher Website-Check + Google-Profil-Tipps |
| Einrichtung | 0 € für die ersten 5 Pilotkunden, danach 99 € einmalig | – |

* **14 Tage gratis testen** senkt die Hürde massiv. Die Software sperrt automatisch, wenn danach nicht bezahlt wird.
* **Monatlich kündbar, Vorauszahlung**: Bezahlt wird am Monatsanfang, so trägst du kein Risiko.
* **Die Software bleibt deine.** Der Kunde mietet den Dienst nur. Das steht so auch im Vertrag: „Nutzungsrecht nur für die Dauer des Abos“.

**Rechnung:** Ein Assistent kostet dich fast nichts. Ein Server für ca. 5 € schafft viele Dutzend Kunden.

| Kunden | Umsatz/Monat (49 €) | Kosten/Monat |
|---|---|---|
| 5 | 245 € | ca. 0–5 € |
| 20 | 980 € | ca. 5–10 € |
| 50 | 2.450 € | ca. 10–20 € |

## 3. Die ersten 30 Tage

**Woche 1 – Vorbereitung**
* Cockpit starten (`npm run setup`, `npm start`) und Einstellungen ausfüllen.
* In der eigenen Stadt suchen: Friseur, Kosmetik, Nagelstudio, Barbier, Massage. Danach „Alle Websites prüfen“.
* Die **Top 20** (höchste „Chance“) auswählen und je einen Website-Check ausdrucken.
* Eine eigene Demo anlegen, z. B. „Demo Salon“, damit du am Handy jederzeit buchen zeigen kannst.

**Woche 2 – Besuche**
* Pro Tag 5–10 Betriebe besuchen, **vormittags unter der Woche** (nicht zur Stoßzeit).
* Ablauf: Website-Check überreichen, eine Frage stellen („Wie oft klingelt das Telefon, während Sie schneiden?“), die Demo am Handy zeigen und die Testphase anbieten.
* Gesprächsleitfaden: Lead öffnen → „Ansprache vorbereiten“ → „Besuch“.
* Ziel: **3 Pilotkunden**. Dafür gibt es 1 Monat gratis, im Gegenzug ein Foto und ein Zitat als Referenz.

**Woche 3 – Einrichten & begleiten**
* Leistungen, Preise und Öffnungszeiten mit dem Betrieb abgleichen.
* Den Buchungslink ins Google-Profil, in die Instagram-Bio und in den WhatsApp-Status setzen. Das ist der wichtigste Schritt für echte Buchungen.
* Kalender-Abo auf dem Handy des Betriebs einrichten.

**Woche 4 – Umwandeln & weiterempfehlen lassen**
* Kurz vor Ende der Testphase zeigen, wie viele Buchungen online kamen. Danach die erste Zahlung erfassen.
* Nach Empfehlungen fragen: „Kennen Sie jemanden, dem das auch Zeit sparen würde?“ Biete dafür einen Gratismonat pro geworbenem Kunden an.
* Nächste Stadt oder Branche durchsuchen.

## 4. Pflichten (kurz, ohne Gewähr)

* Gewerbe anmelden (AT: freies Gewerbe, online meist kostenlos. DE: Gewerbeamt, ca. 20–60 €)
* Kleinunternehmerregelung nutzen, solange möglich (in den Einstellungen umschaltbar)
* Pro Kunde: **Vertrag** (Leistung, Preis, Laufzeit, Kündigung, Nutzungsrecht) + **AV-Vertrag** (DSGVO)
* **Keine Werbe-E-Mails** ohne Einwilligung (auch nicht an Firmen). Besuch und Brief sind in Ordnung.
* Regelmäßige **Backups** (`npm run backup`), denn die Daten deiner Kunden hängen daran

## 5. Später ausbauen (wenn Geld reinkommt)

* SMS- oder WhatsApp-Erinnerungen (kosten pro Nachricht, gut als Aufpreis im Plus-Paket)
* Google-Bewertungen automatisch nach dem Termin anfragen
* Neue Websites für Kunden ohne Website (einmalig + Monatspflege)
* Weitere Branchen: Werkstätten (Reifenwechsel-Saison!), Hundesalons, Fahrschulen, Physiotherapie
* Bezahlter KI-Tarif für mehr Datenschutz und höhere Limits
