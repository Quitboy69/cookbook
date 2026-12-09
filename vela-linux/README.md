# Vela Linux 24.04 „Nordwind“

Vela Linux ist eine echte, bootfähige Linux-Distribution. Sie basiert auf den Paketen von
Ubuntu 24.04 LTS und sieht aus wie die Web-Version in [`../vela-os`](../vela-os):

- GNOME mit dunklem Design und schwebendem Dock unten in der Reihenfolge Dateien, Terminal, Editor, Software, Boxen, Systemmonitor und Einstellungen
- Hintergrundbild „Dämmerung“ (dazu Nordlicht, Ozean und Graphit)
- Segel-Logo in der Anmeldung, im Startbild (Plymouth) und unter Einstellungen → Info
- schlichtes schwarzes GRUB-Menü, Deutsch als Standardsprache, Zeitzone Europe/Berlin
- Live-Benutzer `nutzer`, Rechnername `vela`

Alles stammt aus den offiziellen Ubuntu-Archiven: Kernel, Treiber, Firmware, Sicherheitsupdates.
Snap, Telemetrie (apport, whoopsie, popularity-contest) und das Ubuntu-Branding sind per
APT-Pin ausgeschlossen. Diese Pakete werden auch bei späteren Updates nicht installiert.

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

vela-kernel                        laufender Kernel, CPU-Stufe (x86-64-v1…v4), Secure Boot
vela-kernel hwe | standard         signierte Ubuntu-Kernel (HWE ist voreingestellt)
vela-kernel lowlatency             niedrige Latenz (signiert)
vela-kernel xanmod [lts|edge]      XanMod passend zur CPU (x64v2 oder x64v3)
vela-kernel liquorix               Liquorix

vela-treiber                       passende Treiber (z. B. NVIDIA) anzeigen
vela-treiber installieren          empfohlene Treiber installieren

vela-willkommen --immer            Willkommensdialog erneut öffnen
vela-update [--aufraeumen]         Schnappschuss, Systempakete und Flatpaks aktualisieren
vela-snapshot [erstellen|zurueck]  Schnappschüsse (Btrfs) anzeigen, anlegen, zurücksetzen
vela-system [anwenden|zurueck]     System nach /etc/vela/system.conf einrichten
vela-hardware                      Gerät, Treiber, Akku-Gesundheit und Hardwareprofil anzeigen
```

`vela-kernel` liest die CPU-Flags aus `/proc/cpuinfo` und wählt daraus das passende XanMod-Paket.
CPUs mit AVX2 (x86-64-v3) und AVX-512 bekommen `linux-xanmod-x64v3`, ältere CPUs mit SSE4.2 `x64v2`.
XanMod und Liquorix sind **nicht** für Secure Boot signiert. Das Werkzeug warnt davor, und der
Ubuntu-Kernel bleibt im GRUB-Menü als Rückfall erhalten.

## Woher die Ideen stammen

Vela mischt je ein Kernmerkmal bekannter Distributionen, ohne alles vorzuinstallieren:

| Vorbild | Was Vela übernimmt | Befehl |
|---|---|---|
| Garuda | Btrfs mit `@`/`@home`, Schnappschuss vor jeder Paketänderung, Zurücksetzen | `vela-snapshot` |
| CachyOS | Kernel passend zur CPU-Stufe (x86-64-v3), zram- und E/A-Abstimmung | `vela-kernel` |
| NixOS | Das System als eine Datei, anwenden und zurückrollen; Nix selbst bei Bedarf | `vela-system`, `vela-profile hinzufuegen nix` |
| Parrot | Zufalls-MAC pro WLAN, IPv6-Privatadressen, Firewall ab Werk | – |
| Kali | Werkzeuge als eigenes Profil in einem Ordner, abwählbar | `vela-profile` |
| Bazzite | Steam, Gamescope, GameMode fertig eingerichtet; automatische Updates; Distrobox bei Bedarf | `vela-update`, `vela-profile hinzufuegen container` |

Schnappschüsse brauchen Btrfs (Standard im Installer). Mit ext4 läuft alles andere unverändert.

## Hardwareprofile

Vela erkennt das Gerät über die DMI-Kennung und stellt sich darauf ein. Mitgeliefert ist ein Profil für das
**HP EliteBook 850 G5** (Core i5/i7 der 8. Generation, UHD 620): HuC-Firmware und Bildspeicher-Kompression
für die Intel-Grafik, Hardware-Videodekodierung (VA-API), Audio-Stromsparen und thermald. Der Installer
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
tools/gen-assets.js         erzeugt Hintergründe und Logo (node tools/gen-assets.js rootfs)
```

## Hinweise

- **Werkzeuge-Profil:** Netzwerk- und Sicherheitswerkzeuge nur auf eigenen Systemen oder mit
  ausdrücklicher, schriftlicher Erlaubnis einsetzen. Unerlaubte Zugriffe auf fremde Systeme sind
  strafbar, in Deutschland etwa nach §§ 202a ff. StGB.
- Die Basis bleibt Ubuntu 24.04. Paketquellen, Kernelnamen (`…-generic`) und einige Programminterna
  heißen deshalb weiter so. Sichtbar umbenannt sind Systemname, Logo, Bootmenü, Startbild, Anmeldung,
  Info-Seite, Hintergründe und die Einstellungen.
- Firefox ist nicht vorinstalliert, weil es ihn bei Ubuntu nur als Snap gibt. Stattdessen gibt es
  GNOME Web. Firefox lässt sich über „Software“ aus Flathub installieren.
- XanMod, Liquorix und Flathub brauchen Internet. Sie werden erst auf dem installierten System
  eingerichtet.
