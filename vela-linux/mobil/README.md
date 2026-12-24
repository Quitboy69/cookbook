# Vela Mobile

Ein eigenes Handy-System auf Linux-Basis: Debian 13 als Fundament, die Handy-Oberfläche Phosh als Motor, darüber ein
eigenes Aussehen im Stil von Vela („Nordwind“). Kein iOS und kein Android darunter.

**Stand:** Es läuft im virtuellen Handy (QEMU). Ein Abbild für ein echtes Handy gibt es noch nicht.

## Was drin ist

| Bereich | Umsetzung |
|---|---|
| Sperrbildschirm mit PIN, Dock, App-Übersicht, Schalter | Phosh 0.46 mit eigenem Aussehen (`gestaltung/`) |
| Telefon, SMS/MMS und Chats, Kamera, Internet | GNOME Calls, Chatty, GNOME Snapshot, Firefox |
| Mail, Kalender, Kontakte, Karten, Musik, Notizen, Uhr, Wetter, Rechner, Dateien, Bilder | GNOME-Apps mit Vela-Symbolen |
| Apps laden | „Hafen“ (Debian und Flathub) |
| PIN ändern | `vela-pin`, fragt beim ersten Start nach einer eigenen PIN |
| Android-Apps | Waydroid, auf Tipp eingerichtet (`vela-apps android`) |
| Windows-Programme | Wine, auf Tipp eingerichtet (`vela-apps pc`), bisher nur auf PC-Prozessoren |
| Akku und Speicher | zram, kein Suchindex, kein Laden im Hintergrund außer Sicherheitsupdates am Ladekabel |

iOS-Apps gehen nicht, sie laufen nur auf iOS.

## Bauen und ausprobieren

```sh
sudo ./build-mobil.sh --ziel vm      # etwa zwei Minuten, braucht 6 GB Platz
```

Danach zeigt das Skript den passenden QEMU-Befehl. Die Start-PIN ist `1234`. Schritte lassen sich einzeln wiederholen:
`arbeit-vm/.done-SCHRITT` löschen und neu starten.

Die Vorschau zum Anklicken liegt in `vorschau/`: einfach `index.html` im Browser öffnen. Ändern sich Symbole oder
Hintergründe, erzeugt `python3 gestaltung/symbole.py vorschau ORDNER` neue Vorlagen (`symbole.js` und SVG-Bilder).

## Ordner

| Pfad | Inhalt |
|---|---|
| `build-mobil.sh` | Bau in vier Schritten: Grundsystem, Pakete, Gestaltung, Abbild |
| `pakete.list`, `pakete-vm.list` | Pakete für alle Geräte und nur für die VM |
| `gestaltung/` | Aussehen von Phosh, Symbole und Hintergründe, alles aus Quelltext erzeugt |
| `rootfs/`, `rootfs-vm/` | Eigene Programme und Einstellungen, zusätzliche nur für die VM |
| `vorschau/` | Klickbare Vorschau als Webseite |

## Was getestet ist

Im virtuellen Handy, mit emuliertem Prozessor und ohne Netz:

- Start ohne fehlgeschlagene Dienste, Sperrbildschirm, falsche PIN abgewiesen, richtige PIN öffnet
- PIN ändern: neue PIN gilt, alte nicht mehr, der Schlüsselbund wechselt mit
- alle 22 Apps öffnen ein Fenster

Direkt auf einem PC-Prozessor, ohne Bildschirm: Einrichten der Windows-Programme, danach öffnen ein 64-Bit- und ein
32-Bit-Programm ihr Fenster.

**Nicht getestet:** echte Handys und damit Anrufe, SMS, Kamera, Akkulaufzeit und Aufwachen bei Anrufen, dazu das
Einrichten von Android.

Hinweis zur VM: Ohne KVM stürzt die Software-Grafik (llvmpipe) in QEMU 8.2 mit `-cpu max` ab, weil der Emulator einen
AVX2-Befehl falsch ausführt. Auf einem echten Prozessor läuft dasselbe System. Das VM-Abbild zeichnet deshalb ohne sie.

## Welche Handys in Frage kommen

Das Handy muss sein Startprogramm öffnen lassen. Beim iPhone 14 geht das nicht, es startet nur von Apple unterschriebene
Systeme. Aussichtsreich sind Geräte, die Debian/Mobian schon trägt, etwa OnePlus 6/6T und Google Pixel 3a. Auch dort hat
Linux noch Lücken: Anrufe klappen laut Debian-Wiki nicht immer, und im Tiefschlaf wachen die Geräte bei Anrufen nicht auf.
