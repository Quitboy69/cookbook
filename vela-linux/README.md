# Vela Linux 24.04 „Nordwind“

Vela Linux ist eine echte, bootfähige Linux-Distribution. Sie basiert auf den Paketen von
Ubuntu 24.04 LTS und sieht aus wie die Web-Version in [`../vela-os`](../vela-os):

- Erscheinungsbild „Nordwind“: Nachtblau mit Eis-, Iris- und Orchideen-Tönen, halbtransparente obere Leiste,
  schwebendes Dock unten in der Reihenfolge Dateien, Terminal, Editor, Software, Boxen, Systemmonitor und Einstellungen
- vier animierte Hintergründe auf Desktop und Sperrbildschirm: **Nordwind** (Standard), **Glut**, **Polar** und
  **Neon-Stadt** (siehe unten); jeder ist in den Einstellungen auch als Standbild wählbar
- Segel-Logo in der Anmeldung, im Startbild (Plymouth), im Installer und unter Einstellungen → Info
- eigenes GRUB-Design mit Logo, Schrift Inter und Countdown, Deutsch als Standardsprache, Zeitzone Europe/Berlin
- Live-Benutzer `nutzer`, Rechnername `vela`

Alles stammt aus den offiziellen Ubuntu-Archiven: Kernel, Treiber, Firmware, Sicherheitsupdates.
Snap, Telemetrie (apport, whoopsie, popularity-contest) und das Ubuntu-Branding sind per
APT-Pin ausgeschlossen. Diese Pakete werden auch bei späteren Updates nicht installiert.

**Firefox** ist als echtes deb-Paket dabei (Mozillas eigene APT-Quelle, Signaturschlüssel im Repo geprüft), weil
Ubuntus `firefox`-Paket nur ein Snap-Platzhalter ist. `sudo apt install firefox` und Updates über `apt` funktionieren
damit ohne Snap.

## Warum Vela?

Vela ist Ubuntu 24.04 mit eigenem Kernel und eigenem Desktop. Im Alltag unterscheiden zwei Dinge es von Ubuntu und den
bekannten Ablegern, und beide lassen sich selbst nachprüfen.

### 1. Ein missglücktes Update kostet nichts

- **Vor jeder Paketänderung ein Schnappschuss.** Ein `apt`-Hook legt vor jeder Installation und jedem Update einen
  Btrfs-Schnappschuss an (höchstens einen pro Stunde, die fünf neuesten automatischen bleiben erhalten).
- **Im Startmenü.** Die letzten acht Schnappschüsse stehen im GRUB-Menü unter „Vela Schnappschuesse (frueheren Zustand
  starten)“. Kommt das System nach einem Update nicht mehr hoch, startet man dort den Stand davor, ohne Live-USB und
  ohne Terminal.
- **Zurücksetzen auf Deutsch.** `sudo vela-snapshot zurueck` listet die Schnappschüsse mit Datum und Beschreibung,
  fragt nach und setzt das System zurück, auch wenn man gerade aus einem Schnappschuss gestartet hat. Persönliche
  Dateien (`/home`) liegen in einem eigenen Teilvolume und bleiben dabei unverändert.

Getestet wurde der ganze Weg in einer UEFI-VM auf einer Btrfs-Installation (shim → GRUB): `apt` legt den Schnappschuss
an, der Menüeintrag startet den alten Stand, `vela-snapshot zurueck` stellt ihn dauerhaft wieder her. Das danach
installierte Paket und die danach angelegte Datei sind weg. **Nicht getestet:** echte Hardware. Voraussetzung ist die
Standard-Aufteilung des Installers (Btrfs mit `@` und `@home`); bei anderen Dateisystemen meldet `vela-snapshot`, dass
es keine Schnappschüsse anlegen kann.

Neu ist das Prinzip nicht: openSUSE (Snapper) und Garuda machen es ähnlich. Ubuntu, Debian und Fedora Workstation legen
ab Werk keine Schnappschüsse vor Paketänderungen an und zeigen sie nicht im Startmenü. Vela bringt es fertig mit.

### 2. Ein stilles System, das sich prüfen lässt

Ubuntu bringt Programme für Absturz- und Nutzungsberichte mit (`whoopsie`, `apport`, `ubuntu-report`). In Vela sind sie
nicht installiert und per APT-Pin gesperrt. Darüber hinaus ist ab Werk aus:

- **Firefox:** Telemetrie, Studien, Pocket und gesponserte Vorschläge sind per Richtlinie abgeschaltet und gesperrt
  (zu sehen unter `about:policies` und `about:config`). Den Willkommensdialog beim ersten Start zeigt Firefox weiterhin.
- **GNOME:** Problemberichte, Nutzungsstatistik und Standortdienst sind aus. Zusätzlich ist GeoClue so eingestellt,
  dass er nichts nachschlägt: ohne diese Einstellung fragte er beim Anmelden einen Mozilla-Server
  (`location.services.mozilla.com`) und das lokale Netz nach GPS-Geräten, obwohl der Standortdienst aus war.
- **Netz:** Firewall (`ufw`) an, eingehend alles gesperrt. Der Rechner kündigt sich im lokalen Netz nicht selbst an
  (Avahi ohne Veröffentlichung). Keine Verbindungsprüfung bei Canonical, keine Nachrichten im Anmeldetext (`motd-news`).
- **Nur auf Wunsch:** Tor, die automatische Netzwerkdrucker-Suche (`cups-browsed`) und FluidSynth laufen nicht von
  allein. Einschalten mit `sudo systemctl enable --now tor`, `sudo systemctl enable --now cups-browsed` bzw.
  `systemctl --user enable --now fluidsynth`. GeoClue lässt sich wieder öffnen, indem man
  `/etc/geoclue/conf.d/90-vela-privat.conf` löscht.

`vela-pruefen` zeigt den Zustand auf einen Blick, läuft rein lokal und sendet nichts. So sah die Ausgabe im Live-System
aus (in der VM gemessen; nach der Installation auf Btrfs steht bei „Sicherheitsnetz“ stattdessen, ob und wie viele
Schnappschüsse im Startmenü sind):

```text
Vela Linux 24.04 LTS – Selbstprüfung
Läuft lokal. Es wird nichts gesendet.

Meldungen an Hersteller
  [ok] Keine Absturzberichte, keine Nutzungsstatistik, kein Snap-Store (whoopsie, apport, ubuntu-report, popularity-contest, snapd fehlen)
  [ok] Firefox: Telemetrie, Studien und gesponserte Vorschläge sind per Richtlinie aus
  [ok] GNOME: Problemberichte und Nutzungsstatistik sind aus
  [ok] Keine regelmäßige Verbindungsprüfung bei Canonical

Netz
  [ok] Firewall (ufw) ist aktiv: eingehende Verbindungen sind gesperrt
  [..] Dienste, die auf allen Netzwerkkarten lauschen: udp/39092 (avahi-daemon), udp/49119 (avahi-daemon), udp/5353 (avahi-daemon) (die Firewall blockt eingehende Verbindungen)
  [ok] tor@default läuft nicht
  [ok] cups-browsed läuft nicht
  [ok] Rechner kündigt sich im lokalen Netz nicht an (Avahi veröffentlicht nichts)

Sicherheitsnetz
  [..] Dateisystem overlayfs: Schnappschüsse brauchen Btrfs (Standard im Installer)

System
  Kernel:    7.0.0-44-generic
  Speicher:  1002 MB belegt von 5914 MB
```

**Gemessen** wurde der Netzverkehr eines frisch gestarteten Live-Systems (GNOME, in einer VM, rund sieben Minuten
Leerlauf nach der Anmeldung, Mitschnitt am virtuellen Netzgerät): DNS-Anfragen nur für `ntp.ubuntu.com` (Uhrzeit) und
`dl.flathub.org` (Flathub wird einmalig eingerichtet), TCP-Verbindungen nur zu den Adressen von `dl.flathub.org`. Im
lokalen Netz stellte das System nur Fragen (mDNS nach Scannern und Druckern, WS-Discovery), keine Ankündigungen.
Dabei gab es keine fehlgeschlagenen Systemdienste. Wer selbst nachsehen will: `sudo tcpdump -ni any udp port 53` zeigt
jede DNS-Anfrage.

**Grenzen:** Die VM hatte keinen echten Internetzugang (Verbindungen wurden abgewiesen). Aussagekräftig ist daher, *welche*
Ziele angesprochen werden, nicht wie oft. Wer Firefox, `apt` oder Flathub benutzt, spricht natürlich mit deren Servern.
Vela ist kein Anonymisierungssystem wie Tails, es meldet sich nur nicht ungefragt.

## Profile

| Profil | Inhalt |
|---|---|
| **Spiele** (`gaming`) | Steam, Lutris, GameMode, MangoHud, GOverlay, Vulkan 32/64 Bit, OBS Studio, Treiberverwaltung |
| **Büro** (`office`) | LibreOffice (deutsch), Evolution, Kalender, Kontakte, GIMP, Inkscape, Scannen und Drucken |
| **Werkzeuge** (`security`) | Wireshark, Nmap, tcpdump, Hashcat, John, Hydra, sqlmap, Nikto, gobuster, ffuf, Radare2, aircrack-ng u. a. |

Ins ISO kommen standardmäßig alle drei Profile. Die Werkzeuge sind unauffällig eingeordnet: Im App-Raster
liegt der Ordner „Werkzeuge“ mit der Werkzeug-Konsole und Wireshark. Es gibt kein Hacker-Design.

Immer dabei: Wine (32/64 Bit) und winetricks für Windows-Programme, GNOME Boxen für ganze
Windows-Installationen in einer virtuellen Maschine, Flatpak samt Flathub (wird beim ersten Start mit Internet eingerichtet),
zram-Swap und Spiele-Einstellungen für den Kernel (`vm.max_map_count` u. a.).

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

- **Wayfire** als Wayland-Compositor (Animationen, Unschärfe, weiche Fensterbewegung, Kacheln) – Hyprland gibt es in
  Ubuntu 24.04 nicht, das hier kommt ihm am nächsten.
- Eigene **Leiste** (Waybar) im Nordwind-Design mit Segel als Startknopf, Fensterliste, Uhr, CPU/RAM/Temperatur, Ton,
  Netzwerk, Akku und Ausschalten.
- Startmenü (Fuzzel, `Super+D`), Meldungen (Mako), Terminal (Foot), Dateien (Thunar), Zwischenablage-Verlauf
  (`Super+V`), Bildschirmfoto (`Druck`), Sperrbild (Swaylock) und vier Arbeitsflächen.
- Alle Tastenkürzel: `Super+F1` oder `vela-desktop hilfe`. Eigene Einstellungen: `vela-desktop anpassen`.
- `sudo`, `apt`, Flatpak und alle Programme funktionieren wie überall; GNOME-Programme laufen auch hier.
- Ohne 3D-Beschleunigung (zum Beispiel in einer VM ohne Grafiktreiber) rendert die Sitzung per Software. Sie startet
  dann trotzdem, ist aber deutlich langsamer; Fenster-Effekte wie die Unschärfe kosten dort viel.

**Im Live-System** meldet sich der Benutzer `nutzer` ohne Passwort an. Die GNOME-Anmeldung zeigt dann kein Zahnrad zur
Sitzungswahl, und es startet GNOME. Zum Ausprobieren mit `Strg+Alt+F3` auf eine Textkonsole wechseln, als `nutzer`
anmelden (ohne Passwort) und `vela-desktop` eingeben. Zurück zu GNOME geht es mit `Strg+Alt+F1` bzw. `F2`. Nach der
Installation wählt man die Sitzung wie gewohnt über das Zahnrad der Anmeldung.

**Vela-Anmeldung:** ein eigener Anmeldebildschirm auf Basis von `greetd` (`/usr/libexec/vela-greeter`, GTK4). Standard
bleibt die GNOME-Anmeldung. Umschalten mit `sudo vela-anmeldung vela` bzw. `gdm`, wirksam ab dem nächsten Start.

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

Vela bringt einen eigenen Kernel mit (`7.0…-vela`), gebaut aus dem Ubuntu-HWE-Quellcode mit der Konfiguration
`kernel/vela.config`. Es gibt nichts auszuwählen, die Abstimmung steckt im Kernel:

- übersetzt für **x86-64-v3** (AVX2/BMI2/FMA/MOVBE) und abgestimmt auf Skylake/Kaby Lake – wie bei CachyOS
- volle Präemption bei 1000 Hz für einen reaktionsfreudigen Desktop und gleichmäßige Bildraten
- **NTSync** fest eingebaut (`/dev/ntsync`): schnellere Synchronisation für Spiele über Proton/Wine
- auf Notebook/Desktop zugeschnitten: 256 statt 8192 CPUs, CPU-Masken auf dem Stack
- BBR mit `fq` als Netzwerk-Standard
- NVMe, SATA, Btrfs, zram und BFQ fest eingebaut, Multi-Gen-LRU aktiv
- gleiche Treiber wie der Ubuntu-Kernel, ohne Debug-Ballast und ohne Technik, die auf PCs nicht vorkommt
- Startoptionen `nowatchdog nmi_watchdog=0`, Chipsatz-Watchdogs werden nicht geladen

**Ältere CPUs:** Vor Intel Haswell (2013) bzw. AMD Excavator/Zen fehlt x86-64-v3. Das Bootmenü des
installierten Systems erkennt das und startet dann den Ubuntu-Kernel. Im Live-System dafür den Eintrag
„Vela Linux (Ersatzkernel: ältere Prozessoren, Secure Boot)“ wählen.

**Schutz vor CPU-Lücken** (`vela-kernel schutz`): Intel-CPUs der 6.–9. Generation bremst der Retbleed-Schutz
per IBRS spürbar. Die Stufe **schnell** nutzt stattdessen „Call Depth Tracking“ (`spectre_v2=retpoline
retbleed=stuff`), das die Kernel-Entwickler genau für diese CPUs gebaut haben – deutlich schneller, laut
Kernel-Entwicklern etwas weniger streng; alle anderen Schutzmaßnahmen bleiben. Das EliteBook-Profil stellt
„schnell“ ein. **aus** (`mitigations=off`) gibt es nur mit ausdrücklicher Bestätigung, weil dann Programme
oder Webseiten unter Umständen fremden Speicher auslesen können.

**Treiber:** Der Vela-Kernel enthält dieselben Treiber wie der Ubuntu-Kernel, `linux-firmware` und die
Microcode-Updates sind dabei. Fremdtreiber (NVIDIA, Broadcom-WLAN …) zeigt `vela-treiber` an und installiert
sie über `ubuntu-drivers`; DKMS-Module werden gegen die mitgelieferten Vela-Header gebaut.

**Secure Boot:** Der Vela-Kernel ist mit einem eigenen Schlüssel signiert, den die Firmware zunächst nicht kennt.
Solange das so ist, startet bei aktivem Secure Boot automatisch der von Ubuntu signierte Kernel, der als Ersatz
installiert bleibt. `sudo vela-kernel secureboot` trägt den Schlüssel einmalig ein, danach startet der Vela-Kernel.
Ohne Secure Boot startet er sofort.

Updates: Der Ersatzkernel bekommt Sicherheitsupdates über apt. Ein neuer Vela-Kernel kommt mit einem neuen ISO-Bau
(`kernel/build-kernel.sh` erzeugt die Pakete, die sich auch von Hand installieren lassen).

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
`rootfs/usr/share/vela/hardware/`.

Für alle Geräte gilt: zstd-komprimiertes Live-System, Starteintrag „im Arbeitsspeicher“ (`toram`),
E/A-Planer je Laufwerkstyp, zram-Abstimmung, kein Warten auf das Netzwerk beim Start und weniger
Hintergrunddienste nach der Anmeldung.

## ISO bekommen

### Über GitHub Actions

Der Workflow `.github/workflows/vela-iso.yml` baut das ISO bei jedem Push, der `vela-linux/` ändert.
Er lässt sich auch von Hand starten (Actions → „Vela Linux ISO“ → *Run workflow*). Das fertige
ISO liegt danach als Artefakt `vela-linux-24.04-amd64` beim Workflow-Lauf.

### Selbst bauen (Ubuntu 24.04 oder Debian als Host)

```bash
sudo apt install debootstrap squashfs-tools xorriso dosfstools mtools
sudo ./build.sh                 # alle Profile, xz-Kompression (kleinstes ISO)
sudo ./build.sh --fast          # zstd-Kompression, schneller, ISO etwas größer
sudo ./build.sh --profiles "gaming office"   # ohne Werkzeuge
sudo ./build.sh --clean         # von vorn beginnen
```

Der Bau braucht etwa 30 GB Platz und eine schnelle Internetverbindung (rund 2,5 GB Pakete).
Ergebnis: `out/vela-linux-24.04-amd64.iso` plus `.sha256`. Die Schritte haben Marker in `work/`:
Nach einem Abbruch läuft `./build.sh` an der Stelle weiter, an der es aufgehört hat.

### Auf USB-Stick schreiben

Das ISO ist hybrid und startet per BIOS und per UEFI, auch mit Secure Boot (shim → signierter GRUB).

```bash
sudo dd if=vela-linux-24.04-amd64.iso of=/dev/sdX bs=4M status=progress oflag=sync
```

Unter Windows: Rufus (DD-Modus) oder balenaEtcher.

### In einer VM testen

```bash
qemu-system-x86_64 -enable-kvm -m 6G -smp 4 -cdrom out/vela-linux-24.04-amd64.iso -vga virtio
```

## Installation

Auf dem Live-Desktop und im Dock liegt „Vela Linux installieren“. Das startet den Installer Calamares.
Er partitioniert, auf Wunsch mit LUKS-Verschlüsselung, legt Benutzer, Sprache und Tastatur an und installiert GRUB:

- **UEFI**: Eintrag „vela“ mit Secure-Boot-Kette, zusätzlich ein Rückfallpfad `EFI/boot/bootx64.efi`
- **BIOS**: GRUB im MBR
- **Neben Windows**: os-prober ist aktiv, Windows erscheint im GRUB-Menü

Die Installation braucht kein Internet. Das passende GRUB-Paket (`grub-efi-amd64` bzw. `grub-pc`)
liegt auf dem ISO unter `vela/pool/` und wird vom Installer direkt von dort eingespielt.

Beim ersten Anmelden fragt der Willkommensdialog, welche Profile bleiben sollen. Abgewählte Profile
werden entfernt und lassen sich mit `vela-profile` jederzeit wieder hinzufügen.

## Aufbau des Repos

```text
build.sh                    ISO-Builder (debootstrap → Pakete → Anpassung → SquashFS → Hybrid-ISO)
config/packages/*.list      Paketlisten (base, gaming, office, security)
config/apt-pins.pref        ausgeschlossene Pakete (Snap, Telemetrie, Fremd-Branding)
config/calamares/           Installer: Ablauf, Module, Branding und Diashow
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
- Die Basis bleibt Ubuntu 24.04. Paketquellen, Kernelnamen (`…-generic`) und einige Programminterna
  heißen deshalb weiter so. Sichtbar umbenannt sind Systemname, Logo, Bootmenü, Startbild, Anmeldung,
  Info-Seite, Hintergründe und die Einstellungen.
- Firefox ist als deb-Paket von Mozilla vorinstalliert (siehe oben), nicht als Snap.
- Flathub braucht Internet. Es wird beim ersten Start mit Internetverbindung eingerichtet.
