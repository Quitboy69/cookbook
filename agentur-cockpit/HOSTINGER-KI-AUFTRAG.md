# Auftrag für den Hostinger-KI-Assistenten: vollgebucht Agentur-Cockpit online stellen

**An den Assistenten:** Bitte arbeite genau nach diesem Auftrag, Schritt für Schritt, und melde nach jedem Schritt kurz, was erledigt ist. Wenn du Befehle nicht selbst ausführen kannst, gib dem Inhaber jeden Befehl einzeln zum Einfügen ins Browser-Terminal (hPanel → VPS → Browser-Terminal).

## ⚠️ Die wichtigste Regel

- Die Software in `vollgebucht-server.zip` ist **fertig programmiert und getestet**. Deine Aufgabe ist **nur, sie auf dem VPS in Betrieb zu nehmen**: Dateien, Domain, HTTPS, Start.
- **Nichts neu bauen, nichts umschreiben, kein neues Design.** Keine andere Technik: kein WordPress, kein Website-Baukasten, kein Hostinger Horizons, keine andere Programmiersprache. Dateien in `src/`, `public/` und `scripts/` **nicht ändern**.
- Genau deshalb sieht danach alles so aus und funktioniert so, wie es gebaut wurde: Es läuft exakt dieser Code.
- Wenn etwas nicht klappt: Fehlermeldung zeigen und den Inhaber fragen. Nicht am Code „herumreparieren“.

## Was das ist

- Eine Node.js-22-App in Docker. Die Datenbank ist eine SQLite-Datei im Docker-Volume `cockpit_data`. MySQL ist nicht nötig.
- Caddy (zweiter Container) besorgt HTTPS automatisch (Let's Encrypt) und leitet an die App weiter.
- Adressen danach:
  - `https://app.vollgebucht.com/admin`: das Cockpit
  - `/app`: die Kunden-App
  - Buchungsseiten der Kunden
  - `https://vollgebucht.com`: die Agentur-Seite

## Voraussetzungen

- Hostinger **VPS KVM 1** reicht. Betriebssystem-Vorlage: **„Ubuntu 24.04 with Docker“**. Bei einer anderen Vorlage zuerst Docker Engine und das Docker-Compose-Plugin installieren.
- Die Domain **vollgebucht.com** liegt im selben Hostinger-Konto.
- Die Datei **vollgebucht-server.zip** liegt auf dem Server unter `/root/`. Der Inhaber lädt sie vom Windows-PC hoch, in der PowerShell:
  `scp $HOME\Downloads\vollgebucht-server.zip root@VPS-IP:/root/`
  Das Root-Passwort steht im hPanel beim VPS.

## Schritt 1: DNS (hPanel → Domains → vollgebucht.com → DNS-Einträge)

| Typ | Name | Ziel |
|---|---|---|
| A | `app` | IPv4-Adresse des VPS |
| A | `@` | IPv4-Adresse des VPS |
| A | `www` | IPv4-Adresse des VPS |

- Alte A-, AAAA- und CNAME-Einträge für `@`, `www` und `app` entfernen, zum Beispiel die der Hostinger-Parkseite.
- **MX- und TXT-Einträge (E-Mail) nicht anfassen.**

## Schritt 2: Firewall (hPanel → VPS → Firewall)

Eingehend nur diese Ports erlauben: **22** (SSH), **80** (HTTP), **443** (HTTPS). Port 3000 bleibt zu; die App ist nur über Caddy erreichbar.

## Schritt 3: Dateien entpacken

```bash
apt-get update && apt-get install -y unzip
unzip -o /root/vollgebucht-server.zip -d /opt
cd /opt/vollgebucht
```

## Schritt 4: Passwort-Datei anlegen

```bash
cd /opt/vollgebucht
cp .env.server.example .env
nano .env
```

1. Hinter `ADMIN_PASSWORD=` trägt **der Inhaber selbst** sein Passwort ein (mindestens 12 Zeichen).
2. Die Zeile `BASE_URL=https://app.vollgebucht.com` bleibt so.
3. Speichern mit Strg+O, Enter, Strg+X.
4. Danach `chmod 600 .env` ausführen.

Das Passwort nirgends sonst speichern: nicht in Chats, Tickets oder Notizen.

## Schritt 5: Starten

```bash
cd /opt/vollgebucht
docker compose up -d --build
```

Beim ersten Mal dauert das 1–3 Minuten. Nach einem Neustart des Servers startet alles von selbst wieder.

## Schritt 6: Prüfen (alles muss stimmen)

1. `docker compose ps` zeigt `cockpit` (healthy) und `caddy` als laufend.
2. `curl -fsS https://app.vollgebucht.com/health` antwortet mit `{"ok":true,"app":"agentur-cockpit"}`.
3. Im Browser **https://app.vollgebucht.com/admin** öffnen: Das Schloss-Symbol ist da. Mit dem Passwort anmelden. Die Übersicht des Cockpits erscheint.

Klappt Punkt 2 oder 3 nicht, zeige `docker compose logs --tail=100 cockpit caddy`. Häufigste Ursachen:

- Das DNS zeigt noch nicht auf den VPS. Bis zu 1 Stunde warten, dann `docker compose restart caddy`.
- Port 80 oder 443 ist in der Firewall zu.
- `ADMIN_PASSWORD` fehlt in `.env`. Dann steht „ADMIN_PASSWORD fehlt“ im Log.

## Schritt 7 (optional): Daten vom Windows-PC mitnehmen

Nur wenn der Inhaber seine bisherigen Kunden vom PC übernehmen will:

1. Am PC das Cockpit schließen (schwarzes Fenster zu).
2. Im Ordner `C:\Users\<Name>\Agentur-Cockpit\daten` liegt `cockpit.db`. Gibt es daneben `cockpit.db-wal`, wird die mit hochgeladen.
3. Beide Dateien nach `/opt/vollgebucht/` hochladen, wie die ZIP-Datei per `scp`.
4. Auf dem Server ausführen:

```bash
cd /opt/vollgebucht
docker compose stop cockpit
docker compose run --rm --no-deps -u root cockpit sh -c 'rm -f /data/cockpit.db /data/cockpit.db-wal /data/cockpit.db-shm'
docker compose cp cockpit.db cockpit:/data/cockpit.db
[ -f cockpit.db-wal ] && docker compose cp cockpit.db-wal cockpit:/data/cockpit.db-wal
docker compose run --rm --no-deps -u root cockpit chown -R node:node /data
docker compose start cockpit
```

Angemeldet wird danach mit dem Passwort aus `.env`.

## Schritt 8: Sicherungen

- Die App sichert ihre Datenbank **täglich selbst**: im Volume unter `/data/backups`, die letzten 30 bleiben.
- Zusätzlich im hPanel unter VPS → **Backups** automatische Backups einschalten, falls im Tarif enthalten. **Vor jedem Update einen Snapshot machen.**
- So holst du die Sicherungen in den Server-Ordner: `docker compose cp cockpit:/data/backups ./backups`

## Updates später

Die neue `vollgebucht-server.zip` nach `/root/` hochladen, dann:

```bash
unzip -o /root/vollgebucht-server.zip -d /opt
cd /opt/vollgebucht && docker compose up -d --build
```

`.env` und alle Daten bleiben dabei erhalten.

## ⛔ Niemals

- `docker compose down -v`, `docker volume rm …` oder `docker system prune --volumes` ausführen: Das **löscht alle Kundendaten**.
- Port 3000 nach außen öffnen.
- Code, Design oder Texte der App ändern.

## Am Ende dem Inhaber melden

- ✅ Das Cockpit läuft unter https://app.vollgebucht.com/admin, der Login klappt.
- ✅ Aufs iPhone: in Safari diese Adresse öffnen → Teilen → „Zum Home-Bildschirm“.
- ℹ️ https://vollgebucht.com zeigt die Agentur-Seite, sobald im Cockpit unter **Einstellungen → Agentur-Website** „Öffentlich“ auf **An** steht. Vorher erscheint dort die Anmeldung.
