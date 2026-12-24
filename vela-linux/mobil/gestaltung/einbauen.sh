#!/usr/bin/env bash
# Baut die Gestaltung von Vela Mobile in ein Wurzeldateisystem ein (wird von build-mobil.sh aufgerufen).
# Aufruf (als root):  einbauen.sh WURZELVERZEICHNIS
set -Eeuo pipefail

HIER=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
C=${1:?Aufruf: einbauen.sh WURZELVERZEICHNIS}
[ -x "$C/usr/libexec/phosh" ] || { echo "In $C ist Phosh nicht installiert." >&2; exit 1; }

# Voreinstellungen und Dienste
cp -r --no-preserve=ownership "$HIER/../rootfs/." "$C/"

# Symbole und Hintergründe (die Bilder werden fertig gezeichnet: Weichzeichnen auf dem Handy würde Akku kosten)
python3 "$HIER/symbole.py" thema "$C"
for bild in "$C"/usr/share/backgrounds/vela/*-mobil.svg; do
	rsvg-convert -w 1170 "$bild" -o "${bild%.svg}.png"
done

# Oberfläche
install -Dm755 "$HIER/oberflaeche.py" "$C/usr/lib/vela-mobil/oberflaeche"
install -Dm644 "$HIER/vela.css" "$C/usr/share/vela-mobil/vela.css"
chroot "$C" /usr/lib/vela-mobil/oberflaeche
chroot "$C" glib-compile-schemas --strict /usr/share/glib-2.0/schemas
chroot "$C" gtk-update-icon-cache -q /usr/share/icons/Vela-Mobil
