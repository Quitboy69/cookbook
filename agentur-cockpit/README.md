# Agentur-Cockpit

Deine eigene Software für eine **KI- & Digitalagentur**: Du findest lokale Betriebe ohne Online-Buchung, prüfst ihre Website, zeigst ihnen eine Demo und betreibst danach für jeden Kunden die Dienste **im Monatsabo**: Buchungs-Assistent, Website, Anfragen-Automation, Social Media und IT-Service.

**Nur du hast die Software.** Deine Kunden bekommen ausschließlich den Dienst: Buchungsseite, Chat-Assistent, Website, Kalender und ein Kunden-Portal. Zahlt ein Kunde nicht, pausiert alles automatisch (Kill-Switch).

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
| **Abos & Geld** | Probezeit, Monatspreis, „bezahlt bis“, Kulanzfrist und **automatische Pause bei Nichtzahlung**. Dazu Rechnungen als PDF (Kleinunternehmer DE/AT), Umsatz-Übersicht (MRR) und optional Stripe. |
| **DSGVO** | Buchungs- und Anfragedaten werden nach X Tagen automatisch anonymisiert. Es gibt kein Tracking und eine Muster-Datenschutzseite je Kunde. Buchungsdaten gehen nie an die KI. |

### Alles aus dem Businessplan (die fünf Geschäftsmodelle)

| Bereich (Bild im Plan) | Funktionen im Cockpit |
|---|---|
| **Leistungen & Preise** | Fertiger Katalog mit den Preisen aus dem Plan: Chatbot 450 € (Spanne 300–600 €), Automatisierung 990 € (500–1.500 €), größeres Projekt 2.250 € (1.500–3.000 €), Betreuung 99 €/Monat, Website 799 €, Website-Wartung 49 €/Monat, Social Media 299/599/999 €/Monat, IT-Service. Alles änderbar. |
| **Angebote** | Angebot mit Nummer (AN-2026-0001), aus einem Lead mit einem Klick inkl. **Paket-Empfehlung** passend zum Website-Check. Druckbar als PDF oder per E-Mail. „Angenommen“ macht aus dem Lead einen Kunden: Monatliches kommt ins Abo, Einmaliges wird eine offene Rechnung. |
| **Kunden-Websites (Webdesign)** | Website für jeden Kunden in 4 Designs: *hell*, *elegant* (dunkel/gold), *kraftvoll* (schwarz/gelb), *frisch*. Mit Leistungen & Preisen, Öffnungszeiten, Kontaktformular, Google-Maps-Karte (lädt erst nach Klick), SEO-Text, Impressum & Datenschutz. **Demo-Website direkt aus einem Lead**, um sie beim Besuch am Handy zu zeigen. |
| **Anfragen-Automation (Elektriker-Beispiel)** | Kontaktformular → automatische Kategorie (Notfall, Termin, Angebot, Reklamation …) → Eingangsbestätigung an den Absender → Übersicht an den Betrieb → **Antwortentwurf** (KI oder Vorlage) → optional Weiterleitung ins CRM des Kunden. |
| **Automationen (n8n-Dashboard)** | Workflow-Ketten, Ausführungsprotokoll (ID, Status, Start, Dauer, Modus), Erfolgsquote und Systemübersicht. **Webhooks** für n8n, Make, Zapier, Typeform oder Google Forms: `/lead`, `/anfrage` (Formular), `/ticket` (Support), `/kunde` (Kundendaten), `/daten` (Social-Kennzahlen) – geschützt mit geheimem Token. |
| **Social Media** | Redaktionsplan mit Kontingent je Paket, KI-Ideen, Kennzahlen (Follower, Reichweite, Impressionen, Engagement), Wachstum, Stimmung der Kommentare, **beste Posting-Zeiten** (Heatmap), Plattform-Karten, Top-Beiträge, Format-Vergleich, Konkurrenz-Vergleich und ein Strategie-Board (Ziel, Personas, Säulen, Keywords, Kanäle, Tonalität). |
| **Kalender** | Wochenansicht aller Termine, Erschienen- und No-Show-Quote, Auslastung, Termin manuell eintragen (z. B. telefonische Buchung). |
| **Aufgaben & IT-Service** | Tickets mit Priorität, Fälligkeit und Zuständigen (für euch drei), Checklisten (IT-Einrichtung, Website, Social Media, Automation, Wartung, **Gründung in Österreich**, **30-Tage-Startplan**) und ein IT-Inventar der Kunden mit Ablaufdaten (Lizenzen, Domains, Backups). |
| **Kunden-Portal** | Eigener Link für jeden Betrieb: kommende Termine, Anfragen mit Antwortentwurf zum Kopieren, Social-Media-Plan. Kein Passwort nötig, nicht einbettbar, bei Nichtzahlung gesperrt. |
| **Finanzen (SaaS-Dashboard)** | MRR, ARR, Churn, Ø Umsatz je Kunde, Umsatz-Balken, MRR-Verlauf, neue Kunden pro Monat, Verteilung nach Tarif, Paket und Ort, offene Rechnungen, **Budget & Ausgaben** (Posten aus dem Plan) und ein **Planrechner** („2 Websites × 799 €“, „100 Kunden × 39 €“). |
| **Agentur-Landingpage** | Öffentliche Seite für eure Agentur mit Leistungen, Ablauf und einem **kostenlosen Website-Check** als Lead-Magnet: Jede Prüfung landet automatisch als Lead im Cockpit. Erst sichtbar, wenn du sie in den Einstellungen freischaltest. |
| **Übersicht** | Ziel „3 zahlende Kunden“ mit Fortschritt, To-dos des Tages (dringende Anfragen, fällige Aufgaben, ablaufende Lizenzen, geplante Beiträge) und CSV-Export für Excel/Google Sheets. |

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

> Auf dem PC laufen Lead-Suche, Website-Check, Angebote, Kunden, Abos, Rechnungen, Aufgaben und alle Auswertungen vollständig. Alles, was deine Kunden und deren Kundschaft aufrufen (Buchungsbots, Kunden-Websites, Kontaktformulare, Kunden-Portal, Webhooks, Agentur-Landingpage), ist aber nur erreichbar, solange das Cockpit online läuft – siehe „Kostenlos oder sehr günstig online bringen“. Das lohnt sich ab dem ersten zahlenden Kunden.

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

## Kunden-App: eine App für alle deine Firmen

Deine Kunden bekommen kein eigenes Programm zum Installieren. Es gibt eine einzige App unter `<deine Adresse>/app`, und jede Firma meldet sich dort mit eigenen Zugangsdaten an.

* **Zugangsdaten schreibt das Cockpit**: Beim Kunden unter „Kunden-App“ auf „Zugangsdaten erzeugen“ klicken. Du bekommst ein Zugangsblatt mit Adresse, Benutzername und Passwort zum Drucken oder Kopieren. Das Passwort siehst du nur dieses eine Mal, gespeichert wird nur ein Hash. Mit „Neues Passwort erzeugen“ wird das alte sofort ungültig.
* **Der Betrieb verwaltet sich selbst**: freie Zeiten je Wochentag (mit Mittagspause), Urlaub und geschlossene Tage, Vorlaufzeit, Leistungen mit Dauer und Preis, Termine eintragen und absagen, Anfragen beantworten, eigenes Passwort ändern.
* **Die Kundschaft des Betriebs** bucht über die Buchungsseite `/b/<firma>` oder das Chat-Widget. Sie sieht genau die freien Zeiten, die der Betrieb eingestellt hat. Belegte Zeiten werden abgezogen.
* **Strikt getrennt**: Jede Firma sieht nur ihre eigenen Daten. Die App-Anmeldung öffnet nie dein Cockpit.
* **Automatisch abgedreht**: Ist keine Zahlung bestätigt (Probezeit abgelaufen, Kulanzfrist vorbei, pausiert oder gekündigt), zeigt die App nur noch „Zugang pausiert“. Buchungsseite, Widget und Formular sind dann ebenfalls gesperrt. Erfasst du die Zahlung, läuft alles sofort weiter, und die Daten sind noch da.

Die App läuft dort, wo das Cockpit läuft. Damit sich ein Betrieb von seinem Rechner oder Handy anmelden kann, muss das Cockpit online erreichbar sein (siehe „Kostenlos oder sehr günstig online bringen“).

## Cockpit als App auf dem iPhone (14/15) und Mac

Das Cockpit lässt sich wie eine App installieren – mit eigenem Symbol, im Vollbild, ohne App Store.
Voraussetzung: Es läuft online unter deiner eigenen Adresse mit https (z. B. auf deinem Server).

- **iPhone:** Adresse `https://deine-adresse/admin` in **Safari** öffnen, anmelden, unten auf **Teilen** → **„Zum Home-Bildschirm“**.
- **Mac:** Safari → Menü **Ablage → Zum Dock hinzufügen** (oder in Chrome auf **Installieren** in der Adressleiste).

Auf dem iPhone gibt es unten eine Tab-Leiste (Start, Kunden, Leads, Workflows, **Mehr** mit allen übrigen Bereichen).
Abgestimmt auf iPhone 14 und 15: nichts liegt unter Notch, Dynamic Island oder Home-Leiste, Eingabefelder zoomen beim
Antippen nicht, Querformat wird unterstützt. Alle Daten liegen auf dem Server – am Mac machst du genau dort weiter, wo
du am iPhone aufgehört hast. Du bleibst 30 Tage angemeldet.

Die **Kunden-App** deiner Betriebe (`/app`) bleibt davon unberührt und funktioniert wie bisher.

## Automations-Dashboard: Workflows für jede Firma

Unter **Automationen** gibt es ein einziges Dashboard für alle Firmen. Oben wählst du die Firma und steigst ein. Dann siehst du nur ihre Daten:

* **Workflows als verbundene Bausteine**: Auslöser (neue Anfrage, neue Buchung, Storno) → Bedingung (Kategorie, dringend, Stichwort) → bis zu fünf Schritte (Antwort an die Person, E-Mail an den Betrieb, Aufgabe, Nachricht an dich, Weitergabe an ein anderes System per https).
* **Drei Wege zum Workflow**: selbst zusammenklicken, eine fertige Vorlage einschalten oder dem KI-Assistenten in einem Satz sagen, was passieren soll. Der Entwurf des Assistenten ist zuerst ausgeschaltet. Du prüfst ihn und schaltest ihn ein.
* **Ausführungsverlauf** mit Status, Startzeit, Dauer und Modus. Dazu kommen Erfolgsquote, Webhook-Auslöser und Statistik der Firma.
* **Ehrlicher Status**: Jeder Schritt meldet, ob er wirklich rausging. Ist E-Mail oder Telegram noch nicht verbunden, steht im Verlauf ein gelber Hinweis. Die Mail liegt dann im Protokoll und die Nachricht als Aufgabe im Cockpit, es geht also nichts verloren. Ein Fehler in einem Schritt stoppt die anderen Schritte nicht.
* **Nur solange bezahlt wird**: Ist eine Firma pausiert, sind Formular und Buchung gesperrt. Dann läuft auch kein Workflow.

Eingeschaltete Workflows laufen von selbst bei jedem passenden Ereignis. „Jetzt ausführen“ startet einen Workflow sofort mit Beispieldaten. Aufgaben und Nachrichten daraus sind mit `[Probelauf]` markiert, eine E-Mail an Kund:innen geht dabei nicht raus.

## Dein Ablauf im Alltag

1. **Leads → Leads suchen**: z. B. „Friseur / Barbier“ in deiner Stadt, Umkreis 5 km.
2. **„Alle Websites prüfen“** klicken. Nach ein paar Minuten ist die Liste sortiert:
   * Wer schon ein Buchungssystem hat, wird als *ungeeignet* aussortiert.
   * Oben stehen die besten Chancen: keine Website, schlechte Website oder Buchung nur per Telefon/WhatsApp.
3. Lead öffnen und **„Website-Check drucken“** klicken. Das ist deine Eintrittskarte für den Besuch.
4. Auf **„Demo/Kunde anlegen“** klicken. Leistungen und Öffnungszeiten werden übernommen und Standard-Leistungen der Branche eingetragen. Jetzt kannst du die **Buchungsseite auf dem Handy zeigen**.
5. Gefällt es dem Betrieb, laufen 14 Tage Probezeit. Danach **Zahlung erfassen**, dann läuft der Assistent weiter.
6. Zahlt jemand nicht, folgt nach der Kulanzfrist die automatische Pause. Bereits gebuchte Termine bleiben im Kalender des Betriebs sichtbar.

**Mehr verkaufen als nur den Buchungsbot:**

* Im Lead siehst du eine **Paket-Empfehlung** (z. B. „keine Website → Website im Abo“, „Elektriker → Anfragen-Automation“). „Angebot mit diesen Paketen“ erstellt das Angebot. Wird es angenommen, ist alles gebucht und abgerechnet.
* **„Demo-Website ↗“** zeigt dem Betrieb sofort, wie seine neue Website aussehen könnte.
* Beim Kunden unter **Website** freischalten, Design wählen, Texte anpassen – fertig ist `/w/<kunde>`.
* Unter **Anfragen-Automation** legst du fest, ob nur bestätigt oder auch automatisch vorab geantwortet wird, und ob Anfragen an das CRM des Kunden weitergehen.
* Unter **Portal** erzeugst du den Link, den der Betrieb sich als Lesezeichen speichert.

### Was du dem Kunden gibst (unter Kunde → Einbindung)

* **Link zur Buchungsseite**, z. B. für das Google-Profil, die Instagram-Bio und den WhatsApp-Status
* **Eine Zeile Code** für deren Website (WordPress, Wix, Jimdo …)
* **Kalender-Link**: einmal im Handy-Kalender abonnieren, dann erscheinen alle Termine automatisch

---

## Kostenlos oder sehr günstig online bringen

Damit die Assistenten, Websites und Formulare deiner Kunden rund um die Uhr laufen, muss das Cockpit auf einem Server laufen.

| Variante | Kosten | Geeignet |
|---|---|---|
| **Eigener PC zum Testen** | 0 € | Demos, Ausprobieren (läuft nur, solange der PC an ist) |
| **Eigener PC + Cloudflare Tunnel + eigene Domain** | 0 € (nur Strom) | Start: Cockpit weltweit unter https://app.deine-domain, solange der PC läuft (Anleitung unten) |
| **Oracle Cloud „Always Free“ VM** + kostenlose Subdomain (z. B. DuckDNS) | 0 € (Kreditkarte nur zur Verifizierung) | Start ohne Geld |
| **Hetzner Cloud (Deutschland/Finnland)** | ca. 4–6 €/Monat | Sobald der erste Kunde zahlt – empfohlen (EU-Server, DSGVO) |
| Eigene Domain (.at/.de) | ca. 5–15 €/Jahr | Wirkt professioneller, optional |

**Gratis mit dem eigenen PC (Cloudflare Tunnel):** Das Windows-Programm läuft auf deinem PC, Cloudflare macht es kostenlos unter deiner Domain mit https erreichbar. Kein Router-Umbau nötig.

1. Kostenloses Konto bei cloudflare.com → Domain hinzufügen → Free-Plan. Cloudflare zeigt zwei Nameserver.
2. Beim Domain-Anbieter (z. B. Hostinger → Domains → Nameserver ändern) diese zwei eintragen. Die Domain bleibt dort registriert.
3. Cloudflare → Zero Trust → Networks → Tunnels → Tunnel erstellen (Cloudflared) → Windows → Programm installieren und den angezeigten Befehl als Administrator ausführen.
4. Im Tunnel unter „Public Hostname“: `app` + deine Domain → Typ HTTP → `localhost:3000` (und dasselbe ohne Subdomain für die Agentur-Seite).
5. Im Cockpit: Einstellungen → Verbindungen → Öffentliche Adresse `https://app.deine-domain` → speichern.
6. PC nicht in den Ruhezustand schicken (Energieoptionen) – sonst ist alles offline.

**Auf einem Server mit Docker (z. B. Hostinger VPS):** Schritt für Schritt in [HOSTINGER-KI-AUFTRAG.md](HOSTINGER-KI-AUFTRAG.md). Die Datei kannst du auch direkt dem Hostinger-KI-Assistenten geben.

```bash
cp .env.server.example .env  # ADMIN_PASSWORD eintragen (BASE_URL steht schon drin)
docker compose up -d --build # startet Cockpit + kostenloses HTTPS (Let's Encrypt, Domains im Caddyfile)
```

**Sicherungen:** `npm run backup` (bzw. `docker compose exec cockpit node scripts/backup.js`) legt eine Kopie unter `data/backups/` an (auf dem Server im Docker-Volume, abholen mit `docker compose cp cockpit:/data/backups ./backups`). Richte das täglich ein, zum Beispiel per Cron, und kopiere die Sicherungen auch woandershin. Ohne Backup kann ein Serverausfall alle Kundendaten kosten.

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

**Österreich (Stand 2026 – Werte jedes Jahr beim WKO-Gründerservice, USP oder der SVS nachprüfen):**

* **Gewerbe:** freies Gewerbe „Dienstleistungen in der automatischen Datenverarbeitung und Informationstechnik“. Anmeldung online über GISA (mit ID Austria) oder die WKO. Mit NeuföG-Bestätigung ist die Anmeldung gebührenfrei.
* **Kleinunternehmerregelung** (§ 6 Abs. 1 Z 27 UStG): bis **55.000 € brutto** Jahresumsatz keine Umsatzsteuer, mit 10 % Toleranz für ein Jahr. Kein Vorsteuerabzug. In den Einstellungen umstellbar.
* **Finanzamt:** innerhalb eines Monats nach dem Start melden.
* **SVS:** Mit dem Gewerbeschein bist du ab dem ersten Tag kranken-, pensions- und unfallversichert. Die Kleinunternehmer-Ausnahme gibt es nur auf Antrag (2026: Umsatz bis 55.000 €, Einkünfte bis 6.613,20 € im Jahr). Plane Rücklagen für Nachzahlungen ein.
* **Rechtsform zu dritt:** In einer **OG haften alle Gesellschafter unbeschränkt** mit ihrem Privatvermögen. Eine GmbH braucht mindestens 10.000 € Stammkapital. Haltet in jedem Fall schriftlich fest: Anteile, Gewinnverteilung, Investitionen, Aufgaben, Ausstieg und Entscheidungen.
* Die Checkliste **„Gründung in Österreich“** unter *Aufgaben & IT* führt euch durch die Reihenfolge.

**Für alle Länder:**

* **Kleinunternehmerregelung** in DE: § 19 UStG.
* **Auftragsverarbeitungsvertrag (AV-Vertrag)** mit jedem Kunden abschließen, denn du verarbeitest die Buchungs- und Anfragedaten seiner Kund:innen. Vorlagen gibt es z. B. bei der WKO oder bei Bitkom.
* **Keine Werbe-E-Mails ohne Einwilligung.** Kaltakquise per E-Mail ist in DE und AT auch an Firmen unzulässig. Erlaubt und am wirksamsten ist der **persönliche Besuch** oder ein **Brief**. Der Gratis-Website-Check auf eurer Landingpage bringt Anfragen, die von selbst kommen.
* Websites und Buchungsseiten brauchen ein **Impressum** des Betriebs und eine **Datenschutzerklärung**. Die Muster-Seite unter `/b/<kunde>/datenschutz` passt sich an (KI, Weiterleitung ins CRM), ist aber nur eine Vorlage und ersetzt keine Prüfung.
* Fotos, Texte und Logos für Kunden-Websites nur mit Erlaubnis des Kunden verwenden.

---

## Technik

* Node.js ≥ 22.13, eingebaute SQLite-Datenbank (`data/cockpit.db`), **keine Pflicht-Abhängigkeiten**
* `npm test` startet 51 automatische Tests (Buchungslogik, Abo-Sperre, Website-Check, Angebote, Rechnungen, Anfragen, Webhooks, Portal, Websites, Ende-zu-Ende)
* Sicherheit: Login mit Rate-Limit, CSRF-Schutz, HttpOnly-Cookies, escaped HTML, Spam-Schutz (Honeypot + Rate-Limit) in Buchungs- und Kontaktformularen, Webhooks nur mit geheimem Token, Schutz vor Anfragen an interne Adressen, CSV-Export gegen Formel-Injection gesichert

```
src/
  server.js            Webserver & Routing
  routes/              Seiten (admin-*.js), öffentliche API (public.js), Websites/Portal/Webhooks (public-site.js)
  views/               Layout, Diagramme (charts.js), Kunden-Websites (site.js), Briefkopf (letter.js)
  services/
    leadfinder.js      Firmensuche (OpenStreetMap: Overpass, Ausweich: Nominatim)
    analyzer.js        Website-Check & Erkennung von Buchungssystemen
    slots.js           Freie Termine berechnen
    bookings.js        Buchen, Stornieren, Erinnerungen, Anonymisierung
    billing.js         Abo-Status, Zahlungen, Rechnungsnummern
    ai.js              Gemini (optional) + Vorlagen
    catalog.js         Leistungen, Pakete, Angebote, Einmal-Rechnungen, Paket-Empfehlung
    inquiries.js       Anfragen-Automation (Kategorie, Bestätigung, Antwortentwurf)
    automations.js     Ausführungsprotokoll, Webhooks, Weiterleitung
    social.js          Redaktionsplan, Kennzahlen, Posting-Zeiten
    tasks.js           Aufgaben, Tickets, Checklisten
    analytics.js       MRR/ARR/Churn, Budget, Planrechner
    sites.js           Daten für Kunden- und Demo-Websites
public/widget.js       Der einbettbare Buchungs-Assistent
```
