# Agentur-Cockpit

Deine eigene Software für eine **KI-Automatisierungs-Agentur**: Du findest lokale Betriebe ohne Online-Buchung, prüfst ihre Website, zeigst ihnen eine Demo und betreibst danach für jeden Kunden einen **Buchungs-Assistenten im Monatsabo**.

**Nur du hast die Software.** Deine Kunden bekommen ausschließlich den Dienst: Buchungsseite, Chat-Assistent und Kalender. Zahlt ein Kunde nicht, pausiert sein Assistent automatisch.

> Für den Start brauchst du **kein Geld**: keine Abhängigkeiten außer Node.js und keine Pflicht-Abos. KI, E-Mail und Stripe sind optional.
> Den Geschäftsplan dazu findest du in [STARTPLAN.md](STARTPLAN.md).

---

## Was die Software kann

| Bereich | Funktionen |
|---|---|
| **Leads finden** | Firmen in deiner Umgebung nach Branche suchen (Friseur, Kosmetik, Nagelstudio, Massage, Werkstatt, Physio …). Die Daten kommen kostenlos aus OpenStreetMap. |
| **Website-Check** | Prüft automatisch, ob schon ein Buchungssystem da ist (Treatwell, Shore, Planity, Booksy, Fresha, Calendly und über 30 weitere). Firmen **mit** Buchungssystem werden aussortiert. Dazu kommt eine Bewertung 0–100 mit konkreten Schwächen: kein HTTPS, nicht handytauglich, kein Impressum, Google Fonts (DSGVO), veraltet … |
| **Vergleich & Verkauf** | Ist-Zustand und Verbesserung nebeneinander, ein **druckbarer Website-Check** zum Mitnehmen, Gesprächsleitfaden, Brief und Telefon-Leitfaden. Mit KI werden die Texte persönlicher. |
| **Buchungs-Assistent** | Chat-Widget für die Kunden-Website (eine Zeile Code) plus fertige **Buchungsseite** für Firmen ohne Website. Es gibt keine Doppelbuchungen. Öffnungszeiten, Urlaub, Vorlaufzeit und parallele Termine (Stühle) werden berücksichtigt. |
| **Für deine Kunden** | Alle Termine landen automatisch im Handy-Kalender des Betriebs (Kalender-Abo). Dazu kommen E-Mail-Benachrichtigungen, Bestätigungen und Erinnerungen an Endkunden sowie ein Storno-Link. |
| **Abos & Geld** | Testphase, Monatspreis, „bezahlt bis“, Kulanzfrist und **automatische Pause bei Nichtzahlung**. Dazu Rechnungen als PDF (Kleinunternehmer DE/AT), Umsatz-Übersicht (MRR) und optional Stripe. |
| **DSGVO** | Buchungsdaten werden nach X Tagen automatisch anonymisiert. Es gibt kein Tracking und eine Muster-Datenschutzseite je Kunde. Buchungsdaten gehen nie an die KI. |

---

## Desktop-Version für Windows (ohne Terminal)

1. `Agentur-Cockpit-Windows.zip` entpacken und **`Agentur-Cockpit.exe`** auf den Desktop ziehen.
2. Doppelklick. Wenn Windows „Der Computer wurde durch Windows geschützt“ zeigt: **Weitere Informationen → Trotzdem ausführen** (die exe ist nicht kostenpflichtig signiert).
3. Das Cockpit öffnet sich im Browser. Beim ersten Start legst du dein Passwort fest – fertig.
4. Das schwarze Fenster offen lassen, solange du arbeitest (Fenster schließen = Cockpit beenden).

- Deine Daten liegen in `C:\Users\<Name>\Agentur-Cockpit\daten`, mit täglicher automatischer Sicherung im Ordner `backups`.
- Update: neue exe über die alte kopieren – die Daten bleiben.
- KI-Schlüssel, E-Mail, Telegram und die Online-Adresse trägst du im Cockpit unter **Einstellungen → Verbindungen** ein. Eine `.env` brauchst du nicht.
- Die exe selbst bauen (Entwickler): `npm install && npm run build:exe` → `dist/Agentur-Cockpit-Windows.zip`. Bei jedem Push baut und testet GitHub Actions die exe auf Windows und stellt sie als Download bereit („Agentur-Cockpit Windows-exe“).

> Auf dem PC laufen Lead-Suche, Website-Check, Kunden, Abos und Rechnungen vollständig. Die Buchungsbots deiner Kunden sind aber nur erreichbar, solange das Cockpit online erreichbar ist – siehe „Kostenlos oder sehr günstig online bringen“. Das lohnt sich ab dem ersten zahlenden Kunden.

---

## Schnellstart für Entwickler/Server (Terminal)

1. **Node.js 22 oder neuer** installieren: <https://nodejs.org> (LTS-Version)
2. Im Ordner `agentur-cockpit` ein Terminal öffnen:

```bash
npm install          # optional: installiert nur den E-Mail-Versand (nodemailer)
npm run setup        # erzeugt .env mit sicherem Passwort – Passwort notieren!
npm run demo         # optional: Beispiel-Daten zum Ausprobieren
npm start
```

3. Im Browser **http://localhost:3000/admin** öffnen und mit dem Passwort anmelden.
4. Unter **Einstellungen** deine Daten eintragen: Name der Agentur, Kontakt, Land, Bankdaten.

---

## Dein Ablauf im Alltag

1. **Leads → Leads suchen**: z. B. „Friseur / Barbier“ in deiner Stadt, Umkreis 5 km.
2. **„Alle Websites prüfen“** klicken. Nach ein paar Minuten ist die Liste sortiert:
   * Wer schon ein Buchungssystem hat, wird als *ungeeignet* aussortiert.
   * Oben stehen die besten Chancen: keine Website, schlechte Website oder Buchung nur per Telefon/WhatsApp.
3. Lead öffnen und **„Website-Check drucken“** klicken. Das ist deine Eintrittskarte für den Besuch.
4. Auf **„Demo/Kunde anlegen“** klicken. Leistungen und Öffnungszeiten werden übernommen und Standard-Leistungen der Branche eingetragen. Jetzt kannst du die **Buchungsseite auf dem Handy zeigen**.
5. Gefällt es dem Betrieb, laufen 14 Tage Testphase. Danach **Zahlung erfassen**, dann läuft der Assistent weiter.
6. Zahlt jemand nicht, folgt nach der Kulanzfrist die automatische Pause. Bereits gebuchte Termine bleiben im Kalender des Betriebs sichtbar.

### Was du dem Kunden gibst (unter Kunde → Einbindung)

* **Link zur Buchungsseite**, z. B. für das Google-Profil, die Instagram-Bio und den WhatsApp-Status
* **Eine Zeile Code** für deren Website (WordPress, Wix, Jimdo …)
* **Kalender-Link**: einmal im Handy-Kalender abonnieren, dann erscheinen alle Termine automatisch

---

## Kostenlos oder sehr günstig online bringen

Damit die Assistenten deiner Kunden rund um die Uhr laufen, muss das Cockpit auf einem Server laufen.

| Variante | Kosten | Geeignet |
|---|---|---|
| **Eigener PC zum Testen** | 0 € | Demos, Ausprobieren (läuft nur, solange der PC an ist) |
| **Oracle Cloud „Always Free“ VM** + kostenlose Subdomain (z. B. DuckDNS) | 0 € (Kreditkarte nur zur Verifizierung) | Start ohne Geld |
| **Hetzner Cloud (Deutschland/Finnland)** | ca. 4–6 €/Monat | Sobald der erste Kunde zahlt – empfohlen (EU-Server, DSGVO) |
| Eigene Domain (.at/.de) | ca. 5–15 €/Jahr | Wirkt professioneller, optional |

**Auf einem Server mit Docker:**

```bash
git clone <dein-repo> && cd agentur-cockpit
cp .env.example .env        # ADMIN_PASSWORD, SESSION_SECRET, BASE_URL=https://deine-domain eintragen
nano Caddyfile               # deine Domain eintragen
docker compose up -d         # startet Cockpit + kostenloses HTTPS (Let's Encrypt)
```

**Sicherungen:** `npm run backup` (bzw. `docker compose exec cockpit node scripts/backup.js`) legt eine Kopie unter `data/backups/` an. Richte das täglich ein, zum Beispiel per Cron, und kopiere die Sicherungen auch woandershin. Ohne Backup kann ein Serverausfall alle Kundendaten kosten.

---

## Optionale Extras (in `.env` oder im Cockpit unter Einstellungen → Verbindungen)

| Extra | Kosten | Nutzen |
|---|---|---|
| `GEMINI_API_KEY` ([holen](https://aistudio.google.com/apikey)) | Gratis-Kontingent | KI-Auswertung der Website, persönliche Anschreiben, Chat beantwortet freie Fragen aus der FAQ des Kunden |
| `SMTP_*` | 0 € (eigenes Postfach) | Bestätigungen, Erinnerungen (weniger No-Shows), Benachrichtigung an den Betrieb |
| `TELEGRAM_*` | 0 € | Nachricht aufs Handy bei jeder Buchung und bei Zahlungsproblemen |
| `STRIPE_WEBHOOK_SECRET` | nur Gebühren pro Zahlung | Automatische Abo-Zahlungen. Webhook-URL: `BASE_URL/webhooks/stripe`, Ereignisse: `invoice.paid`, `invoice.payment_failed`, `customer.subscription.deleted`. Die Stripe-Kunden-ID trägst du beim Kunden ein. |

Ohne KI-Schlüssel funktioniert alles mit Vorlagen und Stichwort-Antworten. **Die Terminbuchung selbst nutzt nie KI**: Sie arbeitet regelbasiert, erfindet keine Termine und schickt keine Kundendaten an Dritte.

> Hinweis zum Gemini-Gratis-Kontingent: Google darf Eingaben im kostenlosen Tarif zur Produktverbesserung nutzen. An die KI gehen nur Website-Texte und freie Chat-Fragen, nie Namen oder Telefonnummern. Sobald du verdienst, lohnt der bezahlte Tarif (Kosten im Cent-Bereich).

---

## Rechtliches (kurz – keine Rechtsberatung)

* **Gewerbe anmelden** (z. B. „Dienstleistungen in der automatischen Datenverarbeitung“).
* **Kleinunternehmerregelung** prüfen (DE § 19 UStG / AT § 6 Abs. 1 Z 27 UStG). In den Einstellungen umstellbar.
* **Auftragsverarbeitungsvertrag (AV-Vertrag)** mit jedem Kunden abschließen, denn du verarbeitest die Buchungsdaten seiner Kund:innen. Vorlagen gibt es z. B. bei der WKO oder bei Bitkom.
* **Keine Werbe-E-Mails ohne Einwilligung.** Kaltakquise per E-Mail ist in DE und AT auch an Firmen unzulässig. Erlaubt und am wirksamsten ist der **persönliche Besuch** oder ein **Brief**.
* Die Buchungsseite braucht ein **Impressum** des Betriebs (Feld beim Kunden) und eine **Datenschutzerklärung**. Die Muster-Seite unter `/b/<kunde>/datenschutz` ist eine Vorlage und ersetzt keine Prüfung.

---

## Technik

* Node.js ≥ 22.13, eingebaute SQLite-Datenbank (`data/cockpit.db`), **keine Pflicht-Abhängigkeiten**
* `npm test` startet 23 automatische Tests (Buchungslogik, Abo-Sperre, Website-Check, Ende-zu-Ende)
* Sicherheit: Login mit Rate-Limit, CSRF-Schutz, HttpOnly-Cookies, escaped HTML, Spam-Schutz im Buchungsformular, Schutz vor Anfragen an interne Adressen

```
src/
  server.js            Webserver & Routing
  routes/              Seiten (admin-*.js) und öffentliche API (public.js)
  services/
    leadfinder.js      Firmensuche (OpenStreetMap: Overpass, Ausweich: Nominatim)
    analyzer.js        Website-Check & Erkennung von Buchungssystemen
    slots.js           Freie Termine berechnen
    bookings.js        Buchen, Stornieren, Erinnerungen, Anonymisierung
    billing.js         Abo-Status, Zahlungen, Rechnungsnummern
    ai.js              Gemini (optional) + Vorlagen
public/widget.js       Der einbettbare Buchungs-Assistent
```
