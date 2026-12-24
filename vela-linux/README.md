# Vela Linux 27.04 LTS „Nordwind“

Vela Linux ist eine eigenständige, bootfähige Linux-Distribution auf der Basis von **Debian 13 „trixie“**. Von Ubuntu
ist nichts mehr dabei: kein Snap, keine Canonical-Dienste, keine Ubuntu-Paketquellen. Debian liefert das Fundament und
die Sicherheitsupdates, Kernel, Werkzeuge, Installer und Design bringt Vela selbst mit. Das Aussehen entspricht der
Web-Version in [`../vela-os`](../vela-os):

- Erscheinungsbild „Nordwind“: Nachtblau mit Eis-, Iris- und Orchideen-Tönen, halbtransparente obere Leiste,
  schwebendes Dock unten in der Reihenfolge Dateien, Firefox, Terminal, Editor, Software, Boxen, Systemmonitor und
  Einstellungen (im Live-System steht der Installer davor)
- vier animierte Hintergründe auf Desktop und Sperrbildschirm: **Nordwind** (Standard), **Glut**, **Polar** und
  **Neon-Stadt** (siehe unten); jeder ist in den Einstellungen auch als Standbild wählbar
- Segel-Logo in der Anmeldung, im Startbild (Plymouth), im Installer und unter Einstellungen → Info
- eigenes GRUB-Design mit Logo, Schrift Inter und Countdown, Deutsch als Standardsprache, Zeitzone Europe/Berlin
- GNOME 48 als Desktop, dazu die schlanke eigene Sitzung **Vela Desktop** (siehe unten)
- Live-Benutzer `nutzer`, Rechnername `vela`

## Basis und Unterstützung

| | |
|---|---|
| Paketbasis | Debian 13 „trixie“ mit `main contrib non-free non-free-firmware` |
| Sicherheitsupdates | vom Debian-Sicherheitsteam bis etwa Mitte 2028, danach über Debian LTS bis 30. Juni 2030 |
| Kernel | eigener Vela-Kernel 7.3, als Ersatz der signierte Debian-Kernel 7.3 aus `trixie-backports` |
| Grafik und Firmware | Mesa 26.1 und aktuelle Firmware aus `trixie-backports` (Debian 13 selbst: Kernel 6.12, Mesa 25.0) |
| Firefox | aktuelle Version aus Mozillas eigener APT-Quelle statt Firefox ESR |
| Automatische Updates | Debian-Sicherheitsupdates täglich per `unattended-upgrades` |

„27.04 LTS“ ist Velas eigene Versionsnummer. Wie lange es Sicherheitsupdates gibt, hängt an Debian 13 und steht in der
Tabelle. Nur Kernel, Firmware und Grafiktreiber kommen aus `trixie-backports`, damit aktuelle Hardware läuft
(`/etc/apt/preferences.d/vela-backports.pref`); alles andere ist Debian 13 selbst. Backports betreut das jeweilige
Debian-Team, nicht das Sicherheitsteam.

Snap und Telemetrie (`popularity-contest`) sind per APT-Pin ausgeschlossen und werden auch bei späteren Updates nicht
installiert. **Firefox** kommt als deb-Paket aus Mozillas APT-Quelle (Signaturschlüssel im Repo geprüft), Debians
`firefox-esr` ist gesperrt. Updates laufen ganz normal über `apt`.

## Warum Vela?

Vela ist Debian 13 mit eigenem Kernel, eigenem Desktop und fertiger Einrichtung. Im Alltag unterscheiden zwei Dinge es
von Debian und den bekannten Ablegern, und beide lassen sich selbst nachprüfen.

### 1. Ein missglücktes Update kostet nichts

- **Vor jeder Paketänderung ein Schnappschuss.** Ein `apt`-Hook legt vor jeder Installation und jedem Update einen
  Btrfs-Schnappschuss an (höchstens einen pro Stunde, die fünf neuesten automatischen bleiben erhalten).
- **Im Startmenü.** Die letzten acht Schnappschüsse stehen im GRUB-Menü unter „Vela Schnappschuesse (frueheren Zustand
  starten)“. Kommt das System nach einem Update nicht mehr hoch, startet man dort den Stand davor, ohne Live-USB und
  ohne Terminal. `/boot` liegt auf einer eigenen Partition (damit auch ein verschlüsseltes System startet). Jeder
  Eintrag nimmt darum einen Kernel aus `/boot`, zu dem der Schnappschuss die Module hat. Debian behält nach einem
  Kernel-Update den vorigen Kernel, der Stand von davor startet also mit seinem eigenen Kernel. Solange ein
  Schnappschuss läuft, lässt `update-grub` das gemeinsame Startmenü unverändert.
- **Zurücksetzen auf Deutsch.** `sudo vela-snapshot zurueck` listet die Schnappschüsse mit Datum und Beschreibung,
  fragt nach und setzt das System zurück, auch wenn man gerade aus einem Schnappschuss gestartet hat. Persönliche
  Dateien (`/home`) liegen in einem eigenen Teilvolume und bleiben dabei unverändert.

Auf der Debian-Basis wurde der ganze Weg auf einem frisch installierten System in einer UEFI-VM geprüft:
- Der apt-Hook legt beim Entfernen eines Profils einen Schnappschuss an.
- `vela-snapshot erstellen` legt einen Schnappschuss an, danach kommen ein Testpaket und eine Testdatei dazu.
- Der Schnappschuss startet aus dem Startmenü, ohne Testpaket und Testdatei.
- `vela-snapshot zurueck` setzt das System zurück. Nach dem Neustart läuft das System wieder normal (`@`), Testpaket
  und Testdatei fehlen, und der Stand vor dem Zurücksetzen steht als eigener Schnappschuss im Menü.

Voraussetzung ist die Standard-Aufteilung des Installers (Btrfs mit `@` und
`@home`); bei anderen Dateisystemen meldet `vela-snapshot`, dass es keine Schnappschüsse anlegen kann.

Neu ist das Prinzip nicht: openSUSE (Snapper) und Garuda machen es ähnlich. Debian, Ubuntu und Fedora Workstation legen
ab Werk keine Schnappschüsse vor Paketänderungen an und zeigen sie nicht im Startmenü. Vela bringt es fertig mit.

### 2. Ein stilles System, das sich prüfen lässt

Debian selbst sendet wenig. Der Debian-Installer fragt nur, ob `popularity-contest` eine Nutzungsstatistik schicken
darf; in Vela ist das Paket nicht installiert und gesperrt. Darüber hinaus ist ab Werk aus:

- **Firefox:** Telemetrie, Studien, Pocket und gesponserte Vorschläge sind per Richtlinie abgeschaltet und gesperrt
  (zu sehen unter `about:policies` und `about:config`). Den Willkommensdialog beim ersten Start zeigt Firefox weiterhin.
- **GNOME:** Problemberichte, Nutzungsstatistik und Standortdienst sind aus. Zusätzlich ist GeoClue so eingestellt,
  dass er nichts nachschlägt, weder per WLAN-Ortung im Internet noch nach GPS-Geräten im lokalen Netz.
- **Netz:** Firewall (`ufw`) an, eingehend alles gesperrt. Der Rechner kündigt sich im lokalen Netz nicht selbst an
  (Avahi ohne Veröffentlichung) und beantwortet keine Namensanfragen per LLMNR. Keine regelmäßige
  Verbindungsprüfung bei fremden Servern (Debians `network-manager-config-connectivity-debian` ist gesperrt).
- **KDE Connect** (kommt mit Okular) startet nicht bei jeder Anmeldung. Es kündigte den Rechner sonst im ganzen Netz
  an und wartete auf Verbindungen; öffnet man es, funktioniert es wie gewohnt.
- **Kein Mailserver:** Debians `cron` zieht sonst `exim4` nach, das als Dienst auf `localhost:25` lauscht. Wer Mails
  vom System braucht: `sudo apt install exim4-daemon-light`.
- **Nur auf Wunsch:** Tor, die automatische Netzwerkdrucker-Suche (`cups-browsed`) und FluidSynth laufen nicht von
  allein. Einschalten mit `sudo systemctl enable --now tor`, `sudo systemctl enable --now cups-browsed` bzw.
  `systemctl --user enable --now fluidsynth`. GeoClue lässt sich wieder öffnen, indem man
  `/etc/geoclue/conf.d/90-vela-privat.conf` löscht.

LLMNR, KDE Connect und `exim4` fielen erst bei der Messung des ersten Debian-Baus auf (siehe unten) und sind seitdem
aus.

`vela-pruefen` zeigt den Zustand auf einen Blick, läuft rein lokal und sendet nichts. So sah die Ausgabe im Live-System
aus (in der VM gemessen; nach der Installation auf Btrfs steht bei „Sicherheitsnetz“ stattdessen, ob und wie viele
Schnappschüsse im Startmenü sind):

```text
Vela Linux 27.04 LTS – Selbstprüfung
Läuft lokal. Es wird nichts gesendet.

Meldungen an Hersteller
  [ok] Keine Absturzberichte, keine Nutzungsstatistik, kein Snap-Store (popularity-contest, apport, snapd fehlen)
  [ok] Firefox: Telemetrie, Studien und gesponserte Vorschläge sind per Richtlinie aus
  [ok] GNOME: Problemberichte und Nutzungsstatistik sind aus
  [ok] Keine regelmäßige Verbindungsprüfung bei fremden Servern

Netz
  [ok] Firewall (ufw) ist aktiv: eingehende Verbindungen sind gesperrt
  [..] Dienste, die auf allen Netzwerkkarten lauschen: udp/33507 (avahi-daemon), udp/36985 (avahi-daemon), udp/5353 (avahi-daemon) (die Firewall blockt eingehende Verbindungen)
  [ok] tor@default läuft nicht
  [ok] cups-browsed läuft nicht
  [ok] Rechner kündigt sich im lokalen Netz nicht an (Avahi veröffentlicht nichts)

Sicherheitsnetz
  [..] Dateisystem overlayfs: Schnappschüsse brauchen Btrfs (Standard im Installer)

System
  Kernel:    7.3.4+deb13-amd64
  Speicher:  1072 MB belegt von 5919 MB
```

**Gemessen** wurde der Netzverkehr eines frisch gestarteten Live-Systems (GNOME, in einer VM, rund 15 Minuten ab dem
Einschalten, davon etwa zehn im Leerlauf nach der Anmeldung, Mitschnitt am virtuellen Netzgerät): DNS-Anfragen nur für
`dl.flathub.org` (Flathub wird einmalig eingerichtet) und `0.debian.pool.ntp.org` bis `3.debian.pool.ntp.org`
(Uhrzeit), TCP-Verbindungen nur zu den Adressen von `dl.flathub.org`. Im lokalen Netz stellte das System nur Fragen
(mDNS nach Druckern und Scannern, WS-Discovery), keine Ankündigungen und keine LLMNR-Pakete. Dabei gab es keine
fehlgeschlagenen Systemdienste. Wer selbst nachsehen will: `sudo tcpdump -ni any udp port 53` zeigt jede DNS-Anfrage.

**Grenzen:** Die VM hatte keinen echten Internetzugang (Verbindungen wurden abgewiesen). Aussagekräftig ist daher, *welche*
Ziele angesprochen werden, nicht wie oft. Wer Firefox, `apt` oder Flathub benutzt, spricht natürlich mit deren Servern.
Vela ist kein Anonymisierungssystem wie Tails, es meldet sich nur nicht ungefragt.

## Profile

| Profil | Inhalt |
|---|---|
| **Spiele** (`gaming`) | Steam, Lutris, GameMode, MangoHud, GOverlay, Vulkan 32/64 Bit, OBS Studio |
| **Büro** (`office`) | LibreOffice (deutsch), Evolution, Kalender, Kontakte, GIMP, Inkscape, Okular, PDF Arranger, Scannen und Drucken |
| **Werkzeuge** (`security`) | Wireshark, Nmap, tcpdump, Hashcat, John, Hydra, sqlmap, Nikto, gobuster, ffuf, aircrack-ng, binwalk u. a. |
| **Container** (`container`) | Distrobox mit Podman: andere Distributionen als Container |
| **Nix** (`nix`) | Nix-Paketmanager für reproduzierbare Entwicklungsumgebungen |

Ins ISO kommen standardmäßig Spiele, Büro und Werkzeuge. Container und Nix installiert `vela-profile hinzufuegen`
bei Bedarf aus dem Netz. Die Werkzeuge sind unauffällig eingeordnet: Im App-Raster liegt der Ordner „Werkzeuge“ mit
der Werkzeug-Konsole und Wireshark. Es gibt kein Hacker-Design.

Immer dabei: Wine 10 (32/64 Bit) und winetricks für Windows-Programme, GNOME Boxen für ganze Windows-Installationen in
einer virtuellen Maschine, Flatpak samt Flathub (wird beim ersten Start mit Internet eingerichtet), zram-Swap und
Spiele-Einstellungen für den Kernel (`vm.max_map_count` u. a.). NTSync (`/dev/ntsync`) für Proton/Wine gibt es mit
beiden Kerneln.

## Vela-Werkzeuge

```text
vela-profile                       Übersicht der Profile
vela-profile hinzufuegen spiele    Profil installieren
vela-profile entfernen werkzeuge   Profil entfernen

vela-kernel                        laufender Kernel, Optimierung, Schutzstufe, Secure Boot
vela-kernel secureboot             Vela-Schlüssel eintragen (einmalig, nur mit Secure Boot nötig)
vela-kernel schutz voll|schnell|aus  Schutz vor CPU-Lücken gegen Leistung abwägen
vela-energie                       Stromquelle, Energieprofil, CPU-Leistungsgrenzen, Temperatur
vela-energie automatik an|aus      Netzteil → Leistung, Akku → Ausgewogen (Standard: an)

vela-treiber                       Treiber-Check: jedes Gerät mit Treiber, fehlende Firmware, Fremdtreiber
vela-treiber installieren          empfohlene Fremdtreiber (z. B. NVIDIA) installieren

vela-hintergrund                   animierter Hintergrund: Zustand, szene, an|aus, fps, akku, sperrbildschirm, helligkeit

vela-willkommen --immer            Willkommensdialog erneut öffnen
vela-update [--aufraeumen]         Schnappschuss, Systempakete und Flatpaks aktualisieren
vela-snapshot [erstellen|zurueck]  Schnappschüsse (Btrfs) anzeigen, anlegen, zurücksetzen
vela-system [anwenden|zurueck]     System nach /etc/vela/system.conf einrichten
vela-hardware                      Gerät, Treiber, Akku-Gesundheit und Hardwareprofil anzeigen
vela-pruefen                       Selbstprüfung: Meldungen an Hersteller, Firewall, offene Anschlüsse, Schnappschüsse
```

## Vela Desktop – die schlanke Sitzung

Neben GNOME gibt es eine zweite, eigene Sitzung: **Vela Desktop** (in der Anmeldung über das Zahnrad wählbar). Sie
ist für wenig Arbeitsspeicher und schnelles Arbeiten gebaut, bleibt aber voll ausgestattet:

- **Wayfire** als Wayland-Compositor (Animationen, Unschärfe, weiche Fensterbewegung, Kacheln).
- Eigene **Leiste** (Waybar) im Nordwind-Design mit Segel als Startknopf, Fensterliste, Uhr mit deutschem Datum,
  CPU/RAM/Temperatur, Ton, Netzwerk, Akku und Ausschalten.
- Startmenü (Fuzzel, `Super+D`), Meldungen (Mako), Terminal (Foot), Dateien (Thunar), Zwischenablage-Verlauf
  (`Super+V`), Bildschirmfoto (`Druck`), Sperrbild (Swaylock) und vier Arbeitsflächen.
- Alle Tastenkürzel: `Super+F1` oder `vela-desktop hilfe`. Eigene Einstellungen: `vela-desktop anpassen`.
- `sudo`, `apt`, Flatpak und alle Programme funktionieren wie überall; GNOME-Programme laufen auch hier.
- Ohne 3D-Beschleunigung (zum Beispiel in einer VM ohne Grafiktreiber) rendert die Sitzung per Software. Sie startet
  dann trotzdem, ist aber deutlich langsamer: Fenster-Effekte wie die Unschärfe kosten dort viel, und die Leiste baut
  sich in der VM teils stückweise auf.

**Im Live-System** meldet sich der Benutzer `nutzer` ohne Passwort an. Die GNOME-Anmeldung zeigt dann kein Zahnrad zur
Sitzungswahl, und es startet GNOME. Zum Ausprobieren mit `Strg+Alt+F3` auf eine Textkonsole wechseln, als `nutzer`
anmelden (ohne Passwort) und `vela-desktop` eingeben. Zurück zu GNOME geht es mit `Strg+Alt+F1` bzw. `F2`. Nach der
Installation wählt man die Sitzung wie gewohnt über das Zahnrad der Anmeldung.

**Vela-Anmeldung:** ein eigener Anmeldebildschirm auf Basis von `greetd` (`/usr/libexec/vela-greeter`, GTK4). Standard
bleibt die GNOME-Anmeldung. Umschalten mit `sudo vela-anmeldung vela` bzw. `gdm`, wirksam ab dem nächsten Start.
Auf der Debian-Basis noch nicht getestet.

## Claude Code per `claude`

In jedem Terminal genügt der Befehl `claude`. Beim ersten Aufruf lädt Vela Claude Code mit dem offiziellen
Installationsskript von Anthropic (`https://claude.ai/install.sh`) in dein Home-Verzeichnis (`~/.local/bin`, ohne sudo)
und startet es. Danach meldest du dich mit deinem Claude-Abo oder per API-Schlüssel an; Updates macht Claude Code selbst.
Die Software gehört Anthropic und liegt deshalb nicht im ISO, die Erstinstallation braucht Internet.

## Animierte Hintergründe

| Szene | Aussehen |
|---|---|
| **Nordwind** (Standard) | Polarlicht-Bänder in Eisblau, Iris und Orchidee, die langsam durch einen Sternenhimmel ziehen |
| **Glut** | dieselben Bänder in Bernstein, Rosé und Violett |
| **Polar** | Mint, Türkis und kühles Blau |
| **Neon-Stadt** | Synthwave-Sonne, Zeichenregen und ein Gitterboden, der auf dich zufährt, dazu flackernde Leuchtreklamen |

Welche Szene läuft, folgt dem Hintergrund unter Einstellungen → Hintergrund (Einträge „… (animiert)“) oder
`vela-hintergrund szene glut`. Ein anderes, eigenes Bild schaltet die Animation ab. Alles läuft auch auf dem
Sperrbildschirm; dort ist die Mitte abgedunkelt, damit Uhr und Anmeldefeld lesbar bleiben.

Die GNOME-Erweiterung `vela-hintergrund@vela-linux` zeichnet die Szene mit einem Shader auf der Grafikkarte.
Damit sie keine Leistung kostet, wenn man sie nicht sieht:

- Sie **pausiert**, sobald ein Fenster den Bildschirm füllt (maximiert oder Vollbild), solange ein Spiel GameMode
  benutzt (`gamemoderun %command%` in Steam) und unter dem Sperrbildschirm.
- Am Netzteil zeigt sie 30 Bilder pro Sekunde, im Akkubetrieb 15. Mit `vela-hintergrund akku 0` gibt es im
  Akkubetrieb nur ein Standbild.
- Ohne Grafikbeschleunigung (z. B. in einer VM) und bei ausgeschalteten Animationen
  (Einstellungen → Barrierefreiheit) bleibt es beim Standbild.

`vela-hintergrund aus` schaltet die Animation ab. Dann gilt wieder das Hintergrundbild aus den Einstellungen.

## Der Vela-Kernel

Vela bringt einen eigenen Kernel mit (`7.3.4-vela`), gebaut aus dem Quellcode des Debian-Kernels (`linux` aus
`trixie-backports`) mit den Abweichungen in `kernel/vela.config`. Es gibt nichts auszuwählen, die Abstimmung steckt im
Kernel:

- übersetzt für **x86-64-v3** (AVX2/BMI2/FMA/MOVBE) und abgestimmt auf Skylake/Kaby Lake – wie bei CachyOS
- volle Präemption bei 1000 Hz für einen reaktionsfreudigen Desktop und gleichmäßige Bildraten
- **NTSync** fest eingebaut (`/dev/ntsync`): schnellere Synchronisation für Spiele über Proton/Wine
- auf Notebook/Desktop zugeschnitten: 256 statt 8192 CPUs, CPU-Masken auf dem Stack
- BBR mit `fq` als Netzwerk-Standard
- NVMe, SATA, Btrfs, zram und BFQ fest eingebaut, Multi-Gen-LRU aktiv
- gleiche Treiber wie der Debian-Kernel, ohne Technik, die auf PCs nicht vorkommt
- ohne Debug-Informationen (kleiner, schneller gebaut). Was die BTF-Typinformationen daraus braucht, etwa BPF-LSM oder
  `sched_ext`, gibt es nur mit dem Debian-Kernel
- Startoptionen `nowatchdog nmi_watchdog=0`, Chipsatz-Watchdogs werden nicht geladen

**Ältere CPUs:** Vor Intel Haswell (2013) bzw. AMD Excavator/Zen fehlt x86-64-v3. Das Bootmenü des installierten
Systems erkennt das und startet dann den Debian-Kernel. Im Live-System dafür den Eintrag „Vela Linux (Ersatzkernel:
ältere Prozessoren, Secure Boot)“ wählen.

**Schutz vor CPU-Lücken** (`vela-kernel schutz`): Intel-CPUs der 6.–9. Generation bremst der Retbleed-Schutz
per IBRS spürbar. Die Stufe **schnell** nutzt stattdessen „Call Depth Tracking“ (`spectre_v2=retpoline
retbleed=stuff`), das die Kernel-Entwickler genau für diese CPUs gebaut haben – deutlich schneller, laut
Kernel-Entwicklern etwas weniger streng; alle anderen Schutzmaßnahmen bleiben. Das EliteBook-Profil stellt
„schnell“ ein. **aus** (`mitigations=off`) gibt es nur mit ausdrücklicher Bestätigung, weil dann Programme
oder Webseiten unter Umständen fremden Speicher auslesen können.

**Treiber:** Der Vela-Kernel enthält dieselben Treiber wie der Debian-Kernel, die Firmware-Pakete und die
Microcode-Updates für Intel und AMD sind dabei. Fremdtreiber zeigt `vela-treiber` an: Für NVIDIA nennt `nvidia-detect`
das passende Paket, `vela-treiber installieren` spielt es ein. DKMS-Module werden gegen die mitgelieferten Vela-Header
gebaut. Fehlende Firmware findet `isenkram`.

**Secure Boot:** Der Vela-Kernel ist mit einem eigenen Schlüssel signiert, den die Firmware zunächst nicht kennt.
Solange das so ist, startet bei aktivem Secure Boot automatisch der von Debian signierte Kernel, der als Ersatz
installiert bleibt. `sudo vela-kernel secureboot` trägt den Schlüssel einmalig ein, danach startet der Vela-Kernel.
Ohne Secure Boot startet er sofort.

Updates: Der Debian-Kernel bekommt Updates über apt (`trixie-backports`). Ein neuer Vela-Kernel kommt mit einem neuen
ISO-Bau (`kernel/build-kernel.sh` erzeugt die Pakete, die sich auch von Hand installieren lassen).

## Woher die Ideen stammen

Vela mischt je ein Kernmerkmal bekannter Distributionen, ohne alles vorzuinstallieren:

| Vorbild | Was Vela übernimmt | Befehl |
|---|---|---|
| Garuda | Btrfs mit `@`/`@home`, Schnappschuss vor jeder Paketänderung, Zurücksetzen | `vela-snapshot` |
| CachyOS | Eigener x86-64-v3-Kernel mit NTSync, zram- und E/A-Abstimmung, Energie nach Stromquelle | `vela-kernel`, `vela-energie` |
| NixOS | Das System als eine Datei, anwenden und zurückrollen; Nix selbst bei Bedarf | `vela-system`, `vela-profile hinzufuegen nix` |
| Parrot | Zufalls-MAC pro WLAN, IPv6-Privatadressen, Firewall ab Werk | – |
| Kali | Werkzeuge als eigenes Profil in einem Ordner, abwählbar | `vela-profile` |
| Bazzite | Steam, GameMode, MangoHud fertig eingerichtet; automatische Updates; Distrobox bei Bedarf | `vela-update`, `vela-profile hinzufuegen container` |

Schnappschüsse brauchen Btrfs (Standard im Installer). Mit ext4 läuft alles andere unverändert.

## Hardwareprofile

Vela erkennt das Gerät über die DMI-Kennung und stellt sich darauf ein. Mitgeliefert ist ein Profil für das
**HP EliteBook 850 G5** (Core i5/i7 der 8. Generation, UHD 620): HuC-Firmware und Bildspeicher-Kompression
für die Intel-Grafik, Hardware-Videodekodierung (VA-API), Audio-Stromsparen, thermald, CPU-Schutzstufe
„schnell“ und am Netzteil 25 W Dauerleistung statt 15 W (Intels „Configurable TDP-up“ für i5-8250U/8350U,
wird im Akkubetrieb zurückgenommen; die Firmware kann das sperren, `vela-energie` zeigt den Stand). Der Installer
wendet das Profil an; auf anderen Geräten bleibt es inaktiv. Weitere Profile sind einzelne Dateien unter
`rootfs/usr/share/vela/hardware/`. Das EliteBook-Profil ist auf echter Hardware nicht getestet.

Für alle Geräte gilt: zstd-komprimiertes Live-System, Starteintrag „im Arbeitsspeicher“ (`toram`),
E/A-Planer je Laufwerkstyp, zram-Abstimmung, kein Warten auf das Netzwerk beim Start und weniger
Hintergrunddienste nach der Anmeldung.

## ISO bekommen

### Über GitHub Actions

Der Workflow `.github/workflows/vela-iso.yml` baut das ISO bei jedem Push, der `vela-linux/` ändert.
Er lässt sich auch von Hand starten (Actions → „Vela Linux ISO“ → *Run workflow*). Das fertige
ISO liegt danach als Artefakt `vela-linux-27.04-amd64` beim Workflow-Lauf.

### Selbst bauen

Getestet mit Ubuntu 24.04 als Bausystem (wie im Workflow); ein Debian-System sollte ebenso gehen.

```bash
sudo apt install debootstrap debian-archive-keyring squashfs-tools xorriso dosfstools mtools
sudo ./build.sh                 # alle Profile, Vela-Kernel, xz-Kompression (kleinstes ISO)
sudo ./build.sh --fast          # zstd-Kompression, schneller, ISO etwas größer
sudo ./build.sh --ohne-kernel   # nur der Debian-Kernel: spart den Kernelbau (1 bis 3 Stunden)
sudo ./build.sh --profiles "gaming office"   # ohne Werkzeuge
sudo ./build.sh --clean         # von vorn beginnen
```

Der Bau braucht etwa 30 GB Platz, mit Vela-Kernel rund 7 GB mehr, und eine schnelle Internetverbindung (rund
1,8 GB Pakete, dazu der Kernel-Quellcode). Ergebnis: `out/vela-linux-27.04-amd64.iso` plus `.sha256`. Die Schritte
haben Marker in `work/`: Nach einem Abbruch läuft `./build.sh` an der Stelle weiter, an der es aufgehört hat. Fertige
Kernel-Pakete in `work/kernel-out/` werden wiederverwendet, solange sich `kernel/` und die Debian-Kernelversion nicht
ändern.

### Auf USB-Stick schreiben

Das ISO ist hybrid und startet per BIOS und per UEFI, auch mit Secure Boot (shim → signierter GRUB → signierter
Debian-Kernel).

```bash
sudo dd if=vela-linux-27.04-amd64.iso of=/dev/sdX bs=4M status=progress oflag=sync
```

Unter Windows: Rufus (DD-Modus) oder balenaEtcher.

### In einer VM testen

```bash
qemu-system-x86_64 -enable-kvm -cpu host -m 6G -smp 4 -cdrom out/vela-linux-27.04-amd64.iso -vga virtio
```

Ohne `-cpu host` fehlt der VM meist AVX2. Dann im Bootmenü den Ersatzkernel wählen.

## Installation

Auf dem Live-Desktop und im Dock liegt „Vela Linux installieren“. Das startet den Installer Calamares.
Er partitioniert, auf Wunsch mit LUKS-Verschlüsselung, legt Benutzer, Sprache und Tastatur an und installiert GRUB.
Die Vorgabe „Festplatte löschen“ legt eine EFI-Partition (512 MiB), `/boot` (2 GiB, ext4) und den Rest als Btrfs mit
den Teilvolumes `@` und `@home` an. Eine Swap-Partition gibt es nicht, Vela nutzt zram im Arbeitsspeicher.

- **UEFI**: Eintrag „vela“ mit Secure-Boot-Kette, zusätzlich ein Rückfallpfad `EFI/boot/bootx64.efi`
- **BIOS**: GRUB im MBR
- **Neben Windows**: os-prober ist aktiv, Windows erscheint im GRUB-Menü

Die Installation braucht kein Internet. Das passende GRUB-Paket (`grub-efi-amd64` bzw. `grub-pc`) liegt im
Live-System unter `/usr/share/vela/pool/` und wird vom Installer direkt von dort eingespielt.

Beim ersten Anmelden fragt der Willkommensdialog, welche Profile bleiben sollen. Abgewählte Profile
werden entfernt und lassen sich mit `vela-profile` jederzeit wieder hinzufügen.

**Getestet** in einer UEFI-VM (QEMU, CPU ohne AVX2), alles ohne Internet:
- Installation mit „Festplatte löschen“ und erster Start über den Eintrag „vela“.
- GRUB wählt passend zur CPU den Debian-Kernel, und NTSync läuft.
- Anmeldung bei GNOME, Profil-Auswahl im Willkommensdialog.
- Schnappschüsse wie oben beschrieben.

**Noch nicht getestet:** Secure Boot, BIOS, Verschlüsselung und echte Hardware.

## Aufbau des Repos

```text
build.sh                    ISO-Builder (debootstrap → Pakete → Kernel → Anpassung → SquashFS → Hybrid-ISO)
config/packages/*.list      Paketlisten (base, gaming, office, security, container, nix)
config/apt-pins.pref        ausgeschlossene Pakete (Snap, Telemetrie, Fremd-Branding)
config/apt-backports.pref   Kernel, Firmware, Mesa und NVIDIA aus trixie-backports
config/mozilla.*            Mozillas APT-Quelle und Pin für Firefox
config/calamares/           Installer: Ablauf, Module, Branding und Diashow
kernel/                     Vela-Kernel: Abweichungen (vela.config) und Bauskript (build-kernel.sh)
mobil/                      Vela Mobile: das Handy-System mit eigenem Bauskript (siehe mobil/README.md)
pakete/vela-desktop-base/   Vela-Paket für Logos und Debians Design-Alternativen
rootfs/                     Dateien, die ins System kopiert werden (dconf-Voreinstellungen,
                            Hintergründe, Logo, Plymouth-Design, Vela-Werkzeuge, GRUB-Vorgaben)
tools/marke.py              erzeugt alle Markenbilder aus einer Quelle: Logo, Icons, Hintergründe, GRUB-Design,
                            Startbild und Installer-Bilder (braucht fontTools, uharfbuzz, Pillow, numpy)
tools/hintergrund-standbild.js  rendert ein Standbild aus einem Shader (braucht Playwright), wird von marke.py benutzt
```

## Hinweise

- **Werkzeuge-Profil:** Netzwerk- und Sicherheitswerkzeuge nur auf eigenen Systemen oder mit
  ausdrücklicher, schriftlicher Erlaubnis einsetzen. Unerlaubte Zugriffe auf fremde Systeme sind
  strafbar, in Deutschland etwa nach §§ 202a ff. StGB.
- Die Basis ist Debian 13. Paketquellen, `/etc/debian_version` und die Namen des Debian-Kernels (`…+deb13-amd64`)
  bleiben deshalb, wie sie sind. Sichtbar umbenannt sind Systemname (`/etc/os-release`), Logo, Bootmenü, Startbild,
  Anmeldung, Info-Seite, Hintergründe und die Einstellungen.
- Firefox ist als deb-Paket von Mozilla vorinstalliert (siehe oben), nicht Firefox ESR.
- Flathub braucht Internet. Es wird beim ersten Start mit Internetverbindung eingerichtet.
