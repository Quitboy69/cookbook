#!/usr/bin/env bash
# ---------------------------------------------------------------------------
#  Vela Mobile 27.04 LTS „Nordwind“ – Bauskript für das Handy-System
#
#  Ein eigenes System für Handys auf Basis von Debian 13 „trixie“. Unterbau ist
#  Phosh (Sperrbildschirm, Anrufe, Tastatur), die Gestaltung kommt aus
#  gestaltung/ und rootfs/.
#
#  Aufruf (als root):  sudo ./build-mobil.sh [--ziel vm] [--bis SCHRITT]
#
#  Ziele:      vm        amd64-Abbild zum Ausprobieren in QEMU (Vorgabe)
#  Schritte:   bootstrap  pakete  gestaltung  abbild
#  Umgebung:   WORK=…  OUT=…  MIRROR=http://…/debian
#
#  Die Dateien für echte Handys (arm64) baut dieses Skript noch nicht.
# ---------------------------------------------------------------------------
set -Eeuo pipefail

HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
MIRROR=${MIRROR:-http://deb.debian.org/debian}
SECURITY_MIRROR=${SECURITY_MIRROR:-http://security.debian.org/debian-security}
KEYRING=/usr/share/keyrings/debian-archive-keyring.gpg
SUITE=trixie
VERSION=27.04
NUTZER=vela
PIN=1234            # Start-PIN; beim ersten Start fragt vela-pin nach einer eigenen
ZIEL=vm
BIS=""

say()  { printf '\033[1;36m==>\033[0m \033[1m%s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m!!\033[0m %s\n' "$*" >&2; }
die()  { printf '\033[1;31mFehler:\033[0m %s\n' "$*" >&2; exit 1; }

usage() { sed -n '2,17p' "$0" | sed 's/^# \{0,1\}//'; exit 0; }

# --- Hilfsfunktionen ---------------------------------------------------------

mount_root() {
	mountpoint -q "$C/proc"    || mount -t proc proc "$C/proc"
	mountpoint -q "$C/sys"     || mount -t sysfs sysfs "$C/sys"
	mountpoint -q "$C/dev"     || mount --bind /dev "$C/dev"
	mountpoint -q "$C/dev/pts" || mount --bind /dev/pts "$C/dev/pts"
	mountpoint -q "$C/run"     || mount -t tmpfs tmpfs "$C/run"
	mkdir -p "$C/run/lock"
	rm -f "$C/etc/resolv.conf"
	cp -L /etc/resolv.conf "$C/etc/resolv.conf"
}

umount_root() {
	local m
	for m in run dev/pts dev sys proc; do
		mountpoint -q "$C/$m" 2>/dev/null && umount -l "$C/$m" || true
	done
}

in_chroot() {
	chroot "$C" /usr/bin/env -i \
		HOME=/root TERM="${TERM:-dumb}" LANG=C.UTF-8 LC_ALL=C.UTF-8 \
		PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
		DEBIAN_FRONTEND=noninteractive DEBCONF_NONINTERACTIVE_SEEN=true \
		"$@"
}

# Paketnamen aus Listen lesen (Kommentare und Leerzeilen entfernen)
read_list() { sed -e 's/#.*//' "$@" | tr -s ' \t' '\n\n' | sed '/^$/d' | sort -u; }

# Nur Pakete behalten, die es im Archiv wirklich gibt; fehlende laut melden
available() {
	in_chroot apt-cache policy "$@" 2>/dev/null | awk -v liste="$*" '
		/^[^ ].*:$/      { p = substr($0, 1, length($0) - 1); next }
		/^  Candidate: / { if ($2 != "(none)") { da[p] = 1; sub(/:[^:]*$/, "", p); da[p] = 1 } }
		END {
			n = split(liste, a, " ")
			for (i = 1; i <= n; i++)
				if (a[i] in da) print a[i]
				else print "   nicht im Archiv, übersprungen: " a[i] > "/dev/stderr"
		}'
}

stage() {   # stage NAME FUNKTION – überspringt bereits erledigte Schritte
	local name=$1 fn=$2
	if [ -e "$WORK/.done-$name" ]; then
		say "Schritt »$name« bereits erledigt – übersprungen"
	else
		say "Schritt »$name«"
		"$fn"
		touch "$WORK/.done-$name"
	fi
	if [ "$BIS" = "$name" ]; then say "Angehalten nach Schritt »$name« (--bis)"; exit 0; fi
}

# --- Schritte ----------------------------------------------------------------

s_bootstrap() {
	[ ! -e "$C" ] || die "$C gibt es schon. Bitte den Ordner zuerst selbst löschen."
	debootstrap --arch="$ARCH" --variant=minbase --keyring="$KEYRING" \
		--components=main,contrib,non-free,non-free-firmware \
		--include=ca-certificates,gpg,apt-utils "$SUITE" "$C" "$MIRROR"
	mkdir -p "$C/etc/apt/sources.list.d"
	rm -f "$C/etc/apt/sources.list"
	cat > "$C/etc/apt/sources.list.d/vela-mobil.sources" <<-EOF
	# Paketquellen von Vela Mobile $VERSION LTS (Basis: Debian 13 „trixie“)
	Types: deb
	URIs: $MIRROR
	Suites: $SUITE $SUITE-updates
	Components: main contrib non-free non-free-firmware
	Signed-By: $KEYRING

	Types: deb
	URIs: $SECURITY_MIRROR
	Suites: $SUITE-security
	Components: main contrib non-free non-free-firmware
	Signed-By: $KEYRING
	EOF
}

s_pakete() {
	local pkgs
	mount_root
	printf 'force-unsafe-io\n' > "$C/etc/dpkg/dpkg.cfg.d/vela-bau"      # nur während des Baus, schneller
	printf '#!/bin/sh\nexit 101\n' > "$C/usr/sbin/policy-rc.d"           # im Chroot keine Dienste starten
	chmod 755 "$C/usr/sbin/policy-rc.d"
	in_chroot apt-get update
	mapfile -t pkgs < <(available $(read_list "$HERE/pakete.list" "$HERE/pakete-$ZIEL.list"))
	in_chroot apt-get install -y --no-install-recommends "${pkgs[@]}"
	in_chroot apt-get clean
}

# Schlüsselbund mit der Start-PIN anlegen. Entstünde er erst beim ersten Entsperren, fänden ihn Apps wie Mail bis zum
# nächsten Neustart nicht. Ändert man später die PIN, ändert passwd auch das Passwort des Schlüsselbunds.
schluesselbund() {
	printf '%s' "$PIN" | in_chroot setpriv --reuid=1000 --regid=1000 --clear-groups sh -c '
		export HOME=$1 XDG_RUNTIME_DIR=/tmp/vela-bund
		ring=$HOME/.local/share/keyrings/login.keyring; pin=$(cat)
		[ ! -s "$ring" ] || exit 0
		mkdir -m 700 /tmp/vela-bund
		printf %s "$pin" | gnome-keyring-daemon --foreground --unlock --components=pkcs11 --control-directory=/tmp/vela-bund >/dev/null 2>&1 &
		i=0; until [ -s "$ring" ] || [ $i = 100 ]; do i=$((i + 1)); sleep .1; done
		kill $!; wait $!
		rm -r /tmp/vela-bund
		[ -s "$ring" ]' _ "/home/$NUTZER" || die "Der Schlüsselbund ließ sich nicht anlegen"
}

s_gestaltung() {
	mount_root
	"$HERE/gestaltung/einbauen.sh" "$C"
	[ ! -d "$HERE/rootfs-$ZIEL" ] || cp -r --no-preserve=ownership "$HERE/rootfs-$ZIEL/." "$C/"      # nur für dieses Gerät

	# Benutzer: ein Handy hat genau einen. Die PIN ist sein Passwort, darum sind auch vier Ziffern erlaubt.
	sed -i 's/pam_unix\.so obscure/pam_unix.so minlen=4/' "$C/etc/pam.d/common-password"
	grep -q 'minlen=4' "$C/etc/pam.d/common-password" || die "Regel für kurze PINs passt nicht zu common-password"
	if ! in_chroot id "$NUTZER" >/dev/null 2>&1; then
		in_chroot useradd -m -u 1000 -s /bin/bash -c "Vela" "$NUTZER"
	fi
	in_chroot cp -rT --update=none /etc/skel "/home/$NUTZER"      # auch wenn es den Benutzer aus einem früheren Lauf schon gibt
	in_chroot chown -R "$NUTZER:" "/home/$NUTZER"
	local g
	for g in sudo audio video render input netdev plugdev bluetooth dialout feedbackd; do
		in_chroot getent group "$g" >/dev/null && in_chroot usermod -aG "$g" "$NUTZER"
	done
	printf '%s:%s\n' "$NUTZER" "$PIN" | in_chroot chpasswd
	in_chroot passwd -l root >/dev/null
	schluesselbund

	echo vela-mobil > "$C/etc/hostname"
	printf '127.0.0.1\tlocalhost\n127.0.1.1\tvela-mobil\n' > "$C/etc/hosts"
	sed -i 's/^# *\(de_DE.UTF-8 UTF-8\)/\1/; s/^# *\(en_US.UTF-8 UTF-8\)/\1/' "$C/etc/locale.gen"
	in_chroot locale-gen >/dev/null
	printf 'LANG=de_DE.UTF-8\n' > "$C/etc/locale.conf"
	ln -sf /usr/share/zoneinfo/Europe/Berlin "$C/etc/localtime"

	in_chroot systemctl set-default graphical.target >/dev/null
	in_chroot systemctl enable phosh.service NetworkManager.service ModemManager.service bluetooth.service >/dev/null
	in_chroot systemctl disable getty@tty1.service >/dev/null 2>&1 || true
}

s_abbild() {
	local bild=$OUT/vela-mobil-$VERSION-$ZIEL.img
	umount_root
	rm -f "$C/usr/sbin/policy-rc.d" "$C/etc/dpkg/dpkg.cfg.d/vela-bau" "$C/etc/resolv.conf"
	ln -s /run/systemd/resolve/stub-resolv.conf "$C/etc/resolv.conf"
	: > "$C/etc/machine-id"      # jedes Gerät erzeugt beim ersten Start seine eigene
	mkdir -p "$OUT"
	cp -L "$C"/boot/vmlinuz-* "$OUT/vmlinuz-$ZIEL"
	cp -L "$C"/boot/initrd.img-* "$OUT/initrd-$ZIEL.img"
	rm -f "$bild"
	truncate -s 6G "$bild"
	mkfs.ext4 -q -F -L vela-mobil -d "$C" "$bild"
	say "Fertig: $bild ($(du -h "$bild" | cut -f1) belegt)"
	cat <<-EOF
	Ausprobieren:
	  qemu-system-x86_64 -enable-kvm -m 3G -smp 4 -vga none -device virtio-gpu-pci -device virtio-tablet-pci \\
	    -drive file=$bild,format=raw,if=virtio -kernel $OUT/vmlinuz-$ZIEL -initrd $OUT/initrd-$ZIEL.img \\
	    -append "root=/dev/vda rw quiet"
	EOF
}

# Alles in einer Funktion: bash liest das Skript so vollständig ein, bevor es losläuft.
main() {
	while [ $# -gt 0 ]; do
		case $1 in
			--ziel) ZIEL=$2; shift ;;
			--bis) BIS=$2; shift ;;
			-h|--help) usage ;;
			*) die "Unbekannte Option: $1" ;;
		esac
		shift
	done
	case $ZIEL in
		vm) ARCH=amd64 ;;
		*) die "Unbekanntes Ziel: $ZIEL (bisher gibt es nur: vm)" ;;
	esac
	[ "$(id -u)" = 0 ] || die "Bitte als root starten (sudo ./build-mobil.sh)."
	local t
	for t in debootstrap mkfs.ext4 rsvg-convert python3 glib-compile-schemas; do
		command -v "$t" >/dev/null || die "Werkzeug fehlt: $t"
	done
	[ -s "$KEYRING" ] || die "Debian-Schlüssel fehlen: $KEYRING (apt install debian-archive-keyring)"

	WORK=${WORK:-$HERE/arbeit-$ZIEL}
	OUT=${OUT:-$HERE/out}
	C=$WORK/chroot
	mkdir -p "$WORK"
	trap umount_root EXIT

	stage bootstrap  s_bootstrap
	stage pakete     s_pakete
	stage gestaltung s_gestaltung
	stage abbild     s_abbild
}

main "$@"
exit
