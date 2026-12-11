# Vela Linux 24.04 „Nordwind“

Text für das GitHub-Release (zum Einfügen). Dateien dazu: `vela-linux-24.04-amd64.iso.part1`,
`vela-linux-24.04-amd64.iso.part2` und `SHA256SUMS`. Anleitung zum Anlegen ganz unten.

---

Vela Linux ist Ubuntu 24.04 LTS mit eigenem Kernel, GNOME im dunklen Neon-Design und einer zweiten, schlanken
Sitzung („Vela Desktop“). Snap und Telemetrie sind ausgeschlossen, Firefox kommt als deb-Paket von Mozilla.
Alle Einzelheiten stehen im README im Ordner `vela-linux`.

## Warum Vela?

1. **Ein missglücktes Update kostet nichts.** Vor jeder Paketänderung über `apt` legt Vela automatisch einen
   Btrfs-Schnappschuss an. Die letzten acht stehen im Startmenü unter „Vela Schnappschuesse (frueheren Zustand
   starten)“, damit man auch dann zurückkommt, wenn das System nach einem Update nicht mehr startet.
   `sudo vela-snapshot zurueck` setzt auf Deutsch zurück, `/home` bleibt dabei unverändert. Voraussetzung ist Btrfs,
   die Standard-Aufteilung des Installers.
2. **Ein stilles System, das sich prüfen lässt.** Keine Absturz- und Nutzungsberichte (`whoopsie`, `apport`,
   `ubuntu-report` fehlen und sind gesperrt), Firefox-Telemetrie per Richtlinie gesperrt, GeoClue schlägt nichts nach,
   Tor, `cups-browsed` und FluidSynth laufen nur auf Wunsch, Firewall an. `vela-pruefen` zeigt den Zustand auf einen
   Blick und sendet selbst nichts.

## Herunterladen

GitHub erlaubt pro Datei höchstens 2 GiB, das ISO hat 3,69 GiB. Deshalb gibt es zwei Teile. Beide laden und zu einer
Datei zusammenfügen:

```text
Linux/macOS:  cat vela-linux-24.04-amd64.iso.part1 vela-linux-24.04-amd64.iso.part2 > vela-linux-24.04-amd64.iso
Windows:      copy /b vela-linux-24.04-amd64.iso.part1 + vela-linux-24.04-amd64.iso.part2 vela-linux-24.04-amd64.iso
```

Prüfsumme (SHA-256) des fertigen ISOs, dazu `sha256sum -c SHA256SUMS` (Linux), `shasum -a 256` (macOS) oder
`certutil -hashfile vela-linux-24.04-amd64.iso SHA256` (Windows):

```text
f33fbb74734a2d6b9bdb1f53236e98731cd4e8a173e7582358c34dd79d57abef  vela-linux-24.04-amd64.iso
467c24efa7497053c7f91819c32985e7939f3bc3a7290a15989e9b6973448260  vela-linux-24.04-amd64.iso.part1
04b9cbfdd704c5ee0870a617cb55bdd5e11a745f3966f7d03dbd99d974afed04  vela-linux-24.04-amd64.iso.part2
```

Danach auf einen USB-Stick schreiben (Rufus im DD-Modus, balenaEtcher oder `dd`) oder in einer VM starten.
Das ISO startet per UEFI und BIOS, auch mit Secure Boot.

## Gut zu wissen

- **Ältere Prozessoren ohne AVX2** (vor Intel Haswell, 2013, bzw. AMD Excavator/Zen): im Startmenü
  „Vela Linux (Ersatzkernel: ältere Prozessoren, Secure Boot)“ wählen. Bei aktivem Secure Boot startet der
  Ersatzkernel automatisch, bis der Vela-Schlüssel mit `sudo vela-kernel secureboot` eingetragen ist.
- **Vela Desktop** ist im Live-System nicht über die Anmeldung wählbar (der Live-Benutzer hat kein Passwort). Zum
  Ausprobieren mit `Strg+Alt+F3` auf eine Textkonsole wechseln, als `nutzer` anmelden und `vela-desktop` eingeben.
  Nach der Installation wählt man die Sitzung über das Zahnrad der Anmeldung. Ohne 3D-Beschleunigung (etwa in
  einer VM) läuft sie per Software-Rendering, deutlich langsamer.
- Das **Werkzeuge-Profil** (Wireshark, Nmap, Hashcat u. a.) nur auf eigenen Systemen oder mit ausdrücklicher,
  schriftlicher Erlaubnis einsetzen.

## Stand der Tests

Getestet wurde genau dieses ISO (Lauf 48859006068) in virtuellen Maschinen (QEMU, UEFI, Start über shim → GRUB):

- das ISO bootet, das Kabelnetz kommt hoch, `systemctl --failed` ist leer, `vela-pruefen` ist bis auf zwei Hinweise
  im Live-System (Avahi lauscht, noch kein Btrfs) in Ordnung
- im Leerlauf (die ersten vier bis sieben Minuten) gehen DNS-Anfragen nur an `ntp.ubuntu.com` und `dl.flathub.org`,
  TCP-Verbindungen nur an Flathub; im lokalen Netz stellt das System nur Fragen, es kündigt sich nicht an
- Vela Desktop startet auch ohne 3D-Beschleunigung

Getestet wurden außerdem, mit denselben Skripten und an einem etwas früheren Stand des ISOs, die Schnappschuss-Kette
(apt-Hook, Startmenü-Eintrag, Zurücksetzen) auf einem Btrfs-System mit der Installer-Aufteilung.

**Nicht getestet:** echte Hardware, erzwungenes Secure Boot und die Installation mit dem Installer in diesem Stand.
Die Messungen liefen ohne echten Internetzugang, aussagekräftig ist deshalb, *welche* Ziele angesprochen werden,
nicht wie oft.

## Herkunft

Gebaut von GitHub Actions (Lauf 48859006068, Commit `410868bc213dedee39a01629194725fdfd4148a1`, 11.12.2026), das
Protokoll des Laufs ist einsehbar. Die Pakete stammen aus den Ubuntu-Archiven, Firefox aus Mozillas APT-Quelle.
Build-Skripte, Kernel-Bau und alle Vela-Anpassungen liegen im Ordner `vela-linux` dieses Repositories.

---

## Anleitung: Release anlegen (nicht Teil des Release-Texts)

**Weg 1, mit dem Workflow „Vela Release-Entwurf“ (nichts herunterzuladen):**

1. Die Datei `.github/workflows/vela-release-entwurf.yml` muss auf dem Standard-Branch (`main`) liegen, sonst
   bietet GitHub „Run workflow“ nicht an.
2. Actions → „Vela Release-Entwurf“ → „Run workflow“. Die Vorgaben passen zum geprüften ISO (Lauf 48859006068).
   Der Workflow lädt das ISO aus dem Lauf, prüft die SHA-256, teilt es in zwei Teile, gleicht Release-Text und
   Prüfsummen ab und legt einen **Entwurf** an. Er veröffentlicht nie selbst. Der Test des Anlegens selbst steht noch
   aus (nur die Abläufe davor und danach wurden mit einer Attrappe für `gh` durchgespielt).
3. Auf Wunsch (Häkchen „artefakte_loeschen“, standardmäßig an) löscht er danach alle ISO-Artefakte des
   Repositories, damit niemand das ISO über die Actions-Seite laden kann. Das geschieht erst, wenn der Entwurf mit
   allen drei Dateien nachgeprüft ist.
4. Zum gewünschten Zeitpunkt: Releases → Entwurf öffnen → „Publish release“.

**Weg 2, von Hand** (geht nur, solange das Artefakt noch existiert, spätestens bis 25.12.2026):

1. Artefakt „vela-linux-24.04-amd64“ aus dem Actions-Lauf 48859006068 laden (GitHub-Anmeldung nötig, gültig bis
   25.12.2026) und entpacken. Das ergibt `vela-linux-24.04-amd64.iso` (3 957 047 296 Bytes).
2. Teilen und Prüfsummen schreiben (Linux, macOS, WSL oder Git Bash unter Windows). `split -n 2` teilt in zwei gleich
   große Teile von je 1 978 523 648 Bytes, beide unter dem GitHub-Limit von 2 GiB:

   ```bash
   split -n 2 --numeric-suffixes=1 -a 1 vela-linux-24.04-amd64.iso vela-linux-24.04-amd64.iso.part
   sha256sum vela-linux-24.04-amd64.iso vela-linux-24.04-amd64.iso.part1 vela-linux-24.04-amd64.iso.part2 > SHA256SUMS
   ```

   Die Summen müssen mit denen oben übereinstimmen.
3. Auf GitHub: Releases → „Draft a new release“, Tag `v24.04-nordwind` neu anlegen (Ziel: Commit `410868b`), Titel
   „Vela Linux 24.04 Nordwind“, den Text zwischen den Strichen oben einfügen, `part1`, `part2` und `SHA256SUMS`
   hochladen und als Entwurf speichern.
4. Zum gewünschten Zeitpunkt „Publish release“ drücken. GitHub kann Releases nicht zeitgesteuert veröffentlichen.
