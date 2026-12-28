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
| **Lücken-Retter** | Sagt jemand ab, schreibt das System sofort die Warteliste an. Wer zuerst zusagt, bekommt den Platz. Findet sich niemand, geht der Termin auf Wunsch als Blitz-Termin mit Nachlass online. |
| **Heute frei & Kombi-Termine** | Freie Termine der teilnehmenden Betriebe auf einer gemeinsamen Seite (`/heute`), ohne Provision. Passende Termine in Gehweite lassen sich mit einem Klick zusammen buchen. |
| **Stadtpuls** | Eure Stadt bei Nacht in 3D: Jeder Betrieb ist ein beleuchtetes Haus, jede Buchung läuft live ein. |
| **Vorführung** | Verkaufsgespräch in sieben Szenen, mit dem Namen und den Preisen des Betriebs: am eigenen Handy buchen, eine Absage live retten, Angebot am Bildschirm unterschreiben. Fernbedienung mit Stichworten am Handy. |
| **Einlesen** | Preisliste, Öffnungszeiten oder Visitenkarte fotografieren, das Cockpit füllt die Felder aus. Notizen aus Gesprächen werden zu Wiedervorlagen. |
| **Sprachen** | Cockpit und Kunden-App auf Deutsch, Englisch, Türkisch und Bosnisch/Kroatisch/Serbisch (Auswahl bei der Anmeldung). Buchungsseiten zusätzlich auf Rumänisch, Ungarisch, Ukrainisch und Arabisch. Rechtstexte, Angebote und Rechnungen bleiben deutsch. |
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

## Die Programme für Mac und Windows

Beide Programme enthalten alles, was sie brauchen. Es ist kein Terminal nötig, und die Daten bleiben auf deinem Rechner.

| | Mac | Windows |
|---|---|---|
| Datei | `Agentur-Cockpit-Mac.dmg` (Apple Chip) oder `Agentur-Cockpit-Mac-Intel.dmg` | `Agentur-Cockpit-Windows-Setup.exe` |
| Ab | macOS 14 | Windows 10 (1809) |
| Installieren | Öffnen, Symbol auf „Programme“ ziehen | Doppelklick, ohne Administratorrechte |
| Beim ersten Start | Systemeinstellungen → Datenschutz & Sicherheit → **„Dennoch öffnen“** | **Weitere Informationen → Trotzdem ausführen** |

Der Hinweis beim ersten Start erscheint, weil die Programme nicht kostenpflichtig signiert sind.

* **Der Bon:** Jede neue Buchung wird als Papierbon gedruckt, am MacBook aus der Notch, unter Windows vom oberen Bildschirmrand.
* **Skyline in der Menüleiste:** Je mehr heute gebucht ist, desto mehr Fenster leuchten. Ein Klick zeigt den nächsten Termin.
* **Bühne:** Die Vorführung läuft auf dem zweiten Bildschirm, deine Stichworte bleiben bei dir.
* **Nur am Mac:** Notizen diktieren, Dokumente mit dem iPhone aufnehmen, Touch ID, Texte mit Apple Intelligence auf dem Gerät (ab macOS 26, wenn eingeschaltet).

Deine Daten liegen im Benutzerordner unter `Agentur-Cockpit/daten`, mit täglicher Sicherung im Ordner `backups`. Bei einem Update bleiben sie erhalten.

Selbst bauen (Entwickler): `node mac/bauen.mjs` auf einem Mac, `node windows/bauen.mjs` auf einem Windows-PC. GitHub Actions baut und prüft beide bei jedem Push auf echten Rechnern.

> Auf dem Rechner laufen Lead-Suche, Website-Check, Angebote, Kunden, Abos, Rechnungen, Aufgaben und alle Auswertungen vollständig. Alles, was deine Kunden und deren Kundschaft aufrufen (Buchungsbots, Kunden-Websites, Kontaktformulare, Kunden-Portal, Webhooks, Agentur-Landingpage), ist aber nur erreichbar, solange das Cockpit online läuft – siehe „Kostenlos oder sehr günstig online bringen“. Für zahlende Kunden brauchst du einen Rechner, der immer läuft.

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
4. Auf **„Vorführung“** klicken. Name, Leistungen und Öffnungszeiten werden übernommen. Vor Ort bucht der Betrieb am eigenen Handy, sieht den Lücken-Retter live und kann am Bildschirm unterschreiben.
5. Unterschreibt der Betrieb, entsteht die Rechnung für den ersten Monat. **Zahlung erfassen**, und der Assistent läuft weiter.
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

**Gratis mit dem eigenen Rechner:** Unter **Online-Zugang** genügt ein Schalter. Zum Ausprobieren bekommst du sofort eine Probeadresse mit https, sie wechselt bei jedem Start. Für eure eigene Domain:

1. Kostenloses Konto bei cloudflare.com → Domain hinzufügen → Free-Plan. Cloudflare zeigt zwei Nameserver.
2. Beim Domain-Anbieter (z. B. Hostinger → Domains → Nameserver ändern) diese zwei eintragen. Die Domain bleibt dort registriert.
3. Im Cockpit unter **Online-Zugang** auf **„Mit Cloudflare verbinden“** klicken und im Browser bestätigen. Den Rest erledigt das Cockpit.

Der Rechner darf dabei nicht in den Ruhezustand gehen. Das Cockpit selbst bleibt aus dem Internet gesperrt, bis du es dort ausdrücklich freigibst.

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
* `npm test` startet rund 150 automatische Tests (Buchungslogik, Abo-Sperre, Lücken-Retter, Kombi-Termine, Vorführung, Online-Zugang, Rechnungen, Webhooks, alle Seiten in allen Sprachen)
* Neue Texte übersetzen: `npm run i18n` zeigt, was in `src/i18n/` fehlt, und schreibt die Liste für die Browser-Skripte neu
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
    retter.js          Lücken-Retter: Warteliste, Blitz-Termine
    network.js         Stadt-Netzwerk „Heute frei“ und Kombi-Termine
    show.js            Vorführung für Verkaufsgespräche
    tunnel.js          Online-Zugang über Cloudflare
  i18n/                Übersetzungen (Deutsch ist der Quelltext)
public/widget.js       Der einbettbare Buchungs-Assistent
mac/                   Mac-Programm (Swift)
windows/               Windows-Programm (C#)
```
