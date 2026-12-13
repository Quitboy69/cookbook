# Vela Linux 27.04 LTS „Nordwind“

Text für das GitHub-Release (zum Einfügen). Dateien dazu: `vela-linux-27.04-amd64.iso.part1`,
`vela-linux-27.04-amd64.iso.part2` und `SHA256SUMS`. Anleitung zum Anlegen ganz unten.

---

Vela Linux 27.04 LTS ist eine eigenständige Distribution auf der Basis von Debian 13 „trixie“: eigener Kernel, GNOME 48
im Design „Nordwind“ und eine zweite, schlanke Sitzung („Vela Desktop“). Kein Snap, keine Canonical-Dienste.
Sicherheitsupdates kommen von Debian, bis etwa Mitte 2028 vom Sicherheitsteam und danach über Debian LTS bis Juni
2030. Firefox kommt in der aktuellen Version als deb-Paket von Mozilla. Alle Einzelheiten stehen im README im Ordner
`vela-linux`.

## Warum Vela?

1. **Ein missglücktes Update kostet nichts.** Vor jeder Paketänderung über `apt` legt Vela automatisch einen
   Btrfs-Schnappschuss an. Die letzten acht stehen im Startmenü unter „Vela Schnappschuesse (frueheren Zustand
   starten)“, damit man auch dann zurückkommt, wenn das System nach einem Update nicht mehr startet.
   `sudo vela-snapshot zurueck` setzt auf Deutsch zurück, `/home` bleibt dabei unverändert. Voraussetzung ist Btrfs,
   die Standard-Aufteilung des Installers.
2. **Ein stilles System, das sich prüfen lässt.** Keine Nutzungsstatistik (`popularity-contest` fehlt und ist
   gesperrt), Firefox-Telemetrie per Richtlinie gesperrt, GeoClue schlägt nichts nach, kein LLMNR, kein Mailserver,
   KDE Connect, Tor, `cups-browsed` und FluidSynth laufen nur auf Wunsch, Firewall an. `vela-pruefen` zeigt den
   Zustand auf einen Blick und sendet selbst nichts.

## Herunterladen

GitHub erlaubt pro Datei höchstens 2 GiB, das ISO hat 3,6 GiB. Deshalb gibt es zwei Teile. Beide laden und zu einer
Datei zusammenfügen:

```text
Linux/macOS:  cat vela-linux-27.04-amd64.iso.part1 vela-linux-27.04-amd64.iso.part2 > vela-linux-27.04-amd64.iso
Windows:      copy /b vela-linux-27.04-amd64.iso.part1 + vela-linux-27.04-amd64.iso.part2 vela-linux-27.04-amd64.iso
```

Prüfsumme (SHA-256) des fertigen ISOs, dazu `sha256sum -c SHA256SUMS` (Linux), `shasum -a 256` (macOS) oder
`certutil -hashfile vela-linux-27.04-amd64.iso SHA256` (Windows):

```text
94dd973c35ed36a6e299649360344f75536ce4d23bae02d48e74079763442b7a  vela-linux-27.04-amd64.iso
7d31853d86a8c3f067c8d689a5d9920d5fec79319ea6a915404272c47e620bb1  vela-linux-27.04-amd64.iso.part1
3733040c6817cf928ce92a8f4ad34a8e42995b0624c8d840e6eac0a9ca9233f7  vela-linux-27.04-amd64.iso.part2
```

Danach auf einen USB-Stick schreiben (Rufus im DD-Modus, balenaEtcher oder `dd`) oder in einer VM starten.
Das ISO startet per UEFI und BIOS.

## Gut zu wissen

- **Ältere Prozessoren ohne AVX2** (vor Intel Haswell, 2013, bzw. AMD Excavator/Zen): im Startmenü
  „Vela Linux (Ersatzkernel: ältere Prozessoren, Secure Boot)“ wählen. Das installierte System erkennt das selbst.
  Bei aktivem Secure Boot startet der von Debian signierte Ersatzkernel automatisch, bis der Vela-Schlüssel mit
  `sudo vela-kernel secureboot` eingetragen ist.
- **Vela Desktop** ist im Live-System nicht über die Anmeldung wählbar (der Live-Benutzer hat kein Passwort). Zum
  Ausprobieren mit `Strg+Alt+F3` auf eine Textkonsole wechseln, als `nutzer` anmelden und `vela-desktop` eingeben.
  Nach der Installation wählt man die Sitzung über das Zahnrad der Anmeldung. Ohne 3D-Beschleunigung (etwa in
  einer VM) läuft sie per Software-Rendering, deutlich langsamer.
- Das **Werkzeuge-Profil** (Wireshark, Nmap, Hashcat u. a.) nur auf eigenen Systemen oder mit ausdrücklicher,
  schriftlicher Erlaubnis einsetzen.

## Stand der Tests

Getestet in virtuellen Maschinen (QEMU), nicht auf echter Hardware:

- **Dieses ISO aus dem CI-Lauf:** Live-System per UEFI mit Secure Boot (der von Debian signierte Ersatzkernel startet
  automatisch) und per BIOS mit dem Ersatzkernel, jeweils bis zum GNOME-Desktop.
- **Ein lokal gebautes ISO desselben Stands:** Installation per UEFI auf Btrfs, Neustart, automatische und manuelle
  Schnappschüsse, Start eines Schnappschusses aus dem Startmenü und `vela-snapshot zurueck`.
- **Offen:** der eigene Vela-Kernel mit GNOME. In der VM (emulierte CPU mit AVX2, nur Software-Grafik) startet er,
  die Software-Grafik stürzt dort aber ab und GNOME zeigt „Leider ist ein Problem aufgetreten“. Ob das an der
  Emulation liegt oder auch echte Rechner betrifft, ist nicht geklärt. Ausweg: im Startmenü den Ersatzkernel wählen.
  Ebenfalls nicht getestet: Verschlüsselung und echte Hardware.

## Herkunft

Gebaut von GitHub Actions (Lauf 49086620245, Commit eec67f240b44382da9bd0f809f400c05d9dd776e, 13.12.2026), das Protokoll des Laufs ist einsehbar. Die Pakete stammen aus den
Debian-Archiven (trixie, trixie-updates, trixie-security und für Kernel, Firmware und Mesa trixie-backports), Firefox
aus Mozillas APT-Quelle. Build-Skripte, Kernel-Bau und alle Vela-Anpassungen liegen im Ordner `vela-linux` dieses
Repositories.

---

## Anleitung: Release anlegen (nicht Teil des Release-Texts)

**Vorher:** Das ISO aus dem CI-Lauf selbst in einer VM starten (Live-System, Installation), dann Lauf, Commit, Datum,
Größe und die drei Prüfsummen oben eintragen (für Lauf 49086620245 erledigt). Der Workflow „Vela Release-Entwurf“
ist auf 27.04 eingestellt, sobald die Fassung vom Branch `ccr-fe7cd144-16vmlz-release-workflow` auf `main` liegt.

**Weg 1, mit dem Workflow „Vela Release-Entwurf“ (nichts herunterzuladen):**

1. Die Datei `.github/workflows/vela-release-entwurf.yml` muss auf dem Standard-Branch (`main`) liegen, sonst
   bietet GitHub „Run workflow“ nicht an.
2. Actions → „Vela Release-Entwurf“ → „Run workflow“ mit dem CI-Lauf von 27.04. Der Workflow lädt das ISO aus dem
   Lauf, prüft die SHA-256, teilt es in zwei Teile, gleicht Release-Text und Prüfsummen ab und legt einen **Entwurf**
   an. Er veröffentlicht nie selbst.
3. Auf Wunsch (Häkchen „artefakte_loeschen“, standardmäßig an) löscht er danach alle ISO-Artefakte des
   Repositories, damit niemand das ISO über die Actions-Seite laden kann. Das geschieht erst, wenn der Entwurf mit
   allen drei Dateien nachgeprüft ist.
4. Zum gewünschten Zeitpunkt: Releases → Entwurf öffnen → „Publish release“.

**Weg 2, von Hand** (geht nur, solange das Artefakt noch existiert; GitHub hält es 14 Tage):

1. Artefakt „vela-linux-27.04-amd64“ aus dem Actions-Lauf laden (GitHub-Anmeldung nötig) und entpacken. Das ergibt
   `vela-linux-27.04-amd64.iso`.
2. Teilen und Prüfsummen schreiben (Linux, macOS, WSL oder Git Bash unter Windows). `split -n 2` teilt in zwei gleich
   große Teile, beide unter dem GitHub-Limit von 2 GiB, solange das ISO kleiner als 4 GiB ist:

   ```bash
   split -n 2 --numeric-suffixes=1 -a 1 vela-linux-27.04-amd64.iso vela-linux-27.04-amd64.iso.part
   sha256sum vela-linux-27.04-amd64.iso vela-linux-27.04-amd64.iso.part1 vela-linux-27.04-amd64.iso.part2 > SHA256SUMS
   ```

   Die Summen müssen mit denen oben übereinstimmen.
3. Auf GitHub: Releases → „Draft a new release“, Tag `v27.04-nordwind` neu anlegen (Ziel: der gebaute Commit), Titel
   „Vela Linux 27.04 LTS Nordwind“, den Text zwischen den Strichen oben einfügen, `part1`, `part2` und `SHA256SUMS`
   hochladen und als Entwurf speichern.
4. Zum gewünschten Zeitpunkt „Publish release“ drücken. GitHub kann Releases nicht zeitgesteuert veröffentlichen.
