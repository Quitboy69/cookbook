#!/usr/bin/env bash
# ---------------------------------------------------------------------------
#  Vela Linux – ISO-Builder
#
#  Baut aus echten Paketen der Ubuntu-24.04-Archive ein bootfähiges
#  Hybrid-ISO (BIOS + UEFI mit Secure Boot), Live-System mit Installer.
#
#  Aufruf (als root):   sudo ./build.sh [--fast] [--profiles "gaming office security"]
#                                       [--clean] [--keep-going]
#
#  Umgebungsvariablen:  WORK=…  OUT=…  MIRROR=http://…/ubuntu
# ---------------------------------------------------------------------------
set -Eeuo pipefail

HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
WORK=${WORK:-$HERE/work}
OUT=${OUT:-$HERE/out}
MIRROR=${MIRROR:-http://archive.ubuntu.com/ubuntu}
TARGET_MIRROR=${TARGET_MIRROR:-http://archive.ubuntu.com/ubuntu}
SECURITY_MIRROR=${SECURITY_MIRROR:-http://security.ubuntu.com/ubuntu}
PROFILES=${PROFILES:-"gaming office security"}
SUITE=noble
VERSION=24.04
CODENAME_PRETTY=Nordwind
FAST=0

C=$WORK/chroot      # Wurzeldateisystem des Live-Systems
ISO=$WORK/iso       # Inhalt des ISO-Abbilds

say()  { printf '\033[1;36m==>\033[0m \033[1m%s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m!!\033[0m %s\n' "$*" >&2; }
die()  { printf '\033[1;31mFehler:\033[0m %s\n' "$*" >&2; exit 1; }

usage() {
	sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'
	exit 0
}

while [ $# -gt 0 ]; do
	case $1 in
		--fast) FAST=1 ;;
		--profiles) PROFILES=$2; shift ;;
		--profiles=*) PROFILES=${1#*=} ;;
		--clean) CLEAN=1 ;;
		-h|--help) usage ;;
		*) die "Unbekannte Option: $1" ;;
	esac
	shift
done

[ "$(id -u)" = 0 ] || die "Bitte als root starten (sudo ./build.sh)."
for t in debootstrap mksquashfs xorriso mkfs.vfat mcopy mmd; do
	command -v "$t" >/dev/null || die "Werkzeug fehlt: $t  (apt install debootstrap squashfs-tools xorriso dosfstools mtools)"
done
for p in $PROFILES; do
	[ -f "$HERE/config/packages/$p.list" ] || die "Unbekanntes Profil: $p"
done


# --- Hilfsfunktionen ---------------------------------------------------------

mount_chroot() {
	mountpoint -q "$C/proc"    || mount -t proc proc "$C/proc"
	mountpoint -q "$C/sys"     || mount -t sysfs sysfs "$C/sys"
	mountpoint -q "$C/dev"     || mount --bind /dev "$C/dev"
	mountpoint -q "$C/dev/pts" || mount -t devpts devpts "$C/dev/pts" -o gid=5,mode=620,ptmxmode=666 2>/dev/null \
		|| mount --bind /dev/pts "$C/dev/pts"
	mountpoint -q "$C/run"     || mount -t tmpfs tmpfs "$C/run"
	mkdir -p "$C/run/lock"
	# Namensauflösung während des Baus
	rm -f "$C/etc/resolv.conf"
	cp -L /etc/resolv.conf "$C/etc/resolv.conf" 2>/dev/null || echo "nameserver 8.8.8.8" > "$C/etc/resolv.conf"
	grep -q '^nameserver' "$C/etc/resolv.conf" || echo "nameserver 8.8.8.8" >> "$C/etc/resolv.conf"
}

umount_chroot() {
	local m
	for m in run dev/pts dev sys proc; do
		mountpoint -q "$C/$m" 2>/dev/null && umount -l "$C/$m" || true
	done
}
trap umount_chroot EXIT

in_chroot() {
	chroot "$C" /usr/bin/env -i \
		HOME=/root TERM="${TERM:-dumb}" LANG=C.UTF-8 LC_ALL=C.UTF-8 \
		PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
		DEBIAN_FRONTEND=noninteractive DEBCONF_NONINTERACTIVE_SEEN=true \
		"$@"
}

# Erste vorhandene Datei ausgeben
first_of() { local f; for f; do [ -e "$f" ] && { echo "$f"; return 0; }; done; return 0; }

# Paketnamen aus Listen lesen (Kommentare und Leerzeilen entfernen)
read_list() { sed -e 's/#.*//' "$@" | tr -s ' \t' '\n\n' | sed '/^$/d' | sort -u; }

# Nur Pakete behalten, die es im Archiv wirklich gibt
available() {
	in_chroot bash -c 'for p in "$@"; do
		if apt-cache policy "$p" 2>/dev/null | grep -q "Candidate: [^(]"; then echo "$p"; else echo "   nicht im Archiv, übersprungen: $p" >&2; fi
	done' _ "$@"
}

apt_install() {
	local pkgs
	mapfile -t pkgs < <(available "$@")
	[ ${#pkgs[@]} -gt 0 ] || return 0
	in_chroot apt-get install -y "${pkgs[@]}"
}

stage() {   # stage NAME FUNKTION – überspringt bereits erledigte Schritte
	local name=$1 fn=$2
	if [ -e "$WORK/.done-$name" ]; then
		say "Schritt »$name« bereits erledigt – übersprungen"
		return
	fi
	say "Schritt »$name«"
	"$fn"
	touch "$WORK/.done-$name"
}

# --- Schritte ----------------------------------------------------------------

s_bootstrap() {
	rm -rf "$C"
	debootstrap --arch=amd64 --variant=minbase \
		--components=main,restricted,universe,multiverse \
		--include=ca-certificates,gpg,apt-utils,whiptail \
		"$SUITE" "$C" "$MIRROR"
}

write_sources() {   # write_sources MIRROR SECURITY_MIRROR
	rm -f "$C/etc/apt/sources.list"
	mkdir -p "$C/etc/apt/sources.list.d"
	cat > "$C/etc/apt/sources.list.d/vela.sources" <<-EOF
	# Paketquellen von Vela Linux (Basis: Ubuntu 24.04 LTS)
	Types: deb
	URIs: $1
	Suites: $SUITE $SUITE-updates $SUITE-backports
	Components: main restricted universe multiverse
	Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg

	Types: deb
	URIs: $2
	Suites: $SUITE-security
	Components: main restricted universe multiverse
	Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg
	EOF
}

# Firefox: Das Ubuntu-Paket »firefox« ist nur ein Platzhalter für den Snap-Store (snapd ist bei uns gesperrt).
# Deshalb kommt Firefox direkt von Mozilla als echtes deb-Paket – gleiche Quelle, gleiche Updates wie bei Mozilla.
install_mozilla_repo() {
	install -Dm644 "$HERE/config/mozilla-archive-keyring.gpg" "$C/usr/share/keyrings/mozilla-archive-keyring.gpg"
	install -Dm644 "$HERE/config/mozilla.sources" "$C/etc/apt/sources.list.d/mozilla.sources"
	install -Dm644 "$HERE/config/mozilla.pref" "$C/etc/apt/preferences.d/vela-mozilla.pref"
}

# Optional: HTTPS-Zugriffe (z. B. Mozilla-Quelle) über einen Proxy (VELA_PROXY=http://host:port, VELA_PROXY_CA=/pfad/zur/ca.crt).
# Beides gilt nur während des Baus und wird im Aufräumschritt wieder entfernt – das ISO enthält nichts davon.
lokaler_proxy_ein() {
	[ -n "${VELA_PROXY:-}" ] || return 0
	printf 'Acquire::https::Proxy "%s";\n' "$VELA_PROXY" > "$C/etc/apt/apt.conf.d/99vela-proxy"
	if [ -n "${VELA_PROXY_CA:-}" ]; then
		install -Dm644 "$VELA_PROXY_CA" "$C/usr/local/share/ca-certificates/vela-proxy.crt"
		in_chroot update-ca-certificates >/dev/null 2>&1 || true
	fi
}
lokaler_proxy_aus() {
	rm -f "$C/etc/apt/apt.conf.d/99vela-proxy"
	if [ -e "$C/usr/local/share/ca-certificates/vela-proxy.crt" ]; then
		rm -f "$C/usr/local/share/ca-certificates/vela-proxy.crt"
		in_chroot update-ca-certificates --fresh >/dev/null 2>&1 || true
	fi
}

s_apt() {
	mount_chroot
	write_sources "$MIRROR" "$MIRROR"
	lokaler_proxy_ein
	install -Dm644 "$HERE/config/apt-pins.pref" "$C/etc/apt/preferences.d/vela-pins.pref"
	install_mozilla_repo
	install -Dm644 "$HERE/rootfs/etc/dpkg/dpkg.cfg.d/vela-excludes" "$C/etc/dpkg/dpkg.cfg.d/vela-excludes"
	cat > "$C/etc/apt/apt.conf.d/99vela-build" <<-'EOF'
	APT::Install-Suggests "false";
	Acquire::Retries "5";
	Acquire::Languages "none";
	Dpkg::Options { "--force-confdef"; "--force-confold"; };
	EOF
	cat > "$C/etc/apt/apt.conf.d/20vela" <<-'EOF'
	// Vela: empfohlene Pakete mitinstallieren (wie bei Ubuntu)
	APT::Install-Recommends "true";
	EOF
	# Während des Baus keine Dienste starten
	printf '#!/bin/sh\nexit 101\n' > "$C/usr/sbin/policy-rc.d"
	chmod 755 "$C/usr/sbin/policy-rc.d"
	echo vela > "$C/etc/hostname"

	in_chroot dpkg --add-architecture i386
	in_chroot debconf-set-selections <<-'EOF'
	steam steam/question select I AGREE
	steam steam/license note
	steam-installer steam/question select I AGREE
	steam-installer steam/license note
	wireshark-common wireshark-common/install-setuid boolean true
	macchanger macchanger/automatically_run boolean false
	keyboard-configuration keyboard-configuration/layoutcode string de
	keyboard-configuration keyboard-configuration/xkb-keymap select de
	keyboard-configuration keyboard-configuration/modelcode string pc105
	tzdata tzdata/Areas select Europe
	tzdata tzdata/Zones/Europe select Berlin
	locales locales/default_environment_locale select de_DE.UTF-8
	locales locales/locales_to_be_generated multiselect de_DE.UTF-8 UTF-8, en_US.UTF-8 UTF-8
	console-setup console-setup/charmap47 select UTF-8
	libc6 libraries/restart-without-asking boolean true
	EOF
	in_chroot apt-get update
	in_chroot apt-get -y dist-upgrade
}

s_base() {
	mount_chroot
	mapfile -t pkgs < <(read_list "$HERE/config/packages/base.list")
	apt_install "${pkgs[@]}"
	# Bootloader-Pakete für den Installer (BIOS bzw. UEFI) bereitlegen,
	# sie schließen sich gegenseitig aus und kommen deshalb nicht ins Live-System.
	rm -rf "$WORK/pool"; mkdir -p "$WORK/pool" "$C/tmp/pool"
	in_chroot sh -c 'cd /tmp/pool && apt-get download grub-pc grub-efi-amd64'
	mv "$C"/tmp/pool/*.deb "$WORK/pool/"
	rmdir "$C/tmp/pool"
}

s_profiles() {
	mount_chroot
	local p
	for p in $PROFILES; do
		say "  Profil: $p"
		mapfile -t pkgs < <(read_list "$HERE/config/packages/$p.list")
		apt_install "${pkgs[@]}"
	done
}

s_kernel() {
	# Eigener Kernel (kernel/vela.config). Fertige Pakete in $KERNEL_OUT werden wiederverwendet,
	# solange sich kernel/ nicht geändert hat (Stempel = Prüfsumme der Dateien, wie der CI-Cache).
	local ko=${KERNEL_OUT:-$WORK/kernel-out} base srcver stempel
	base=$(ls "$C"/boot/config-*-generic | sort -V | tail -1)
	stempel=$( { cat "$HERE"/kernel/*; echo "${VELA_KCFLAGS:-}"; } | sha256sum | cut -c1-16)
	if [ "$(cat "$ko/stempel" 2>/dev/null)" != "$stempel" ] || ! ls "$ko"/linux-image-*-vela_*.deb >/dev/null 2>&1; then
		srcver=$(chroot "$C" dpkg-query -W -f='${Version}' "linux-modules-${base##*/config-}")
		"$HERE/kernel/build-kernel.sh" "$base" "$srcver" "$ko" "$WORK/kernel-build"
		echo "$stempel" > "$ko/stempel"
	fi
	mount_chroot
	mkdir -p "$C/tmp/k"
	cp "$ko"/linux-image-*-vela_*.deb "$ko"/linux-headers-*-vela_*.deb "$C/tmp/k/"
	in_chroot sh -c 'apt-get install -y /tmp/k/*.deb'
	rm -r "$C/tmp/k"
	install -D -m644 "$ko/vela-mok.der" "$C/usr/share/vela/vela-mok.der"
	[ -f "$ko/optimierung" ] && install -m644 "$ko/optimierung" "$C/usr/share/vela/kernel-optimierung"
	return 0
}

s_overlay() {
	# Eigene Dateien über das System legen (Eigentümer root)
	cp -dR --preserve=mode,timestamps "$HERE/rootfs/." "$C/"
	mkdir -p "$C/etc/calamares"
	cp -dR --preserve=mode,timestamps "$HERE/config/calamares/." "$C/etc/calamares/"
	mkdir -p "$C/usr/share/vela/profile"
	cp "$HERE"/config/packages/*.list "$C/usr/share/vela/profile/"
	echo "$PROFILES" | tr ' ' '\n' | sed '/^$/d' > "$C/usr/share/vela/profile/vorinstalliert"
	chmod 755 "$C"/usr/bin/vela-* "$C"/usr/lib/vela/* 2>/dev/null || true
}

s_configure() {
	mount_chroot
	in_chroot bash -euo pipefail -s <<-'EOF'
	# --- Branding: Systemkennung über dpkg-divert, damit Updates sie nicht überschreiben
	for f in /usr/lib/os-release /etc/lsb-release /etc/issue /etc/issue.net; do
		if [ -z "$(dpkg-divert --list "$f")" ]; then
			cp -a "$f" "$f.ubuntu"
			dpkg-divert --local --no-rename --divert "$f.ubuntu" --add "$f"
		fi
		install -m644 "/usr/share/vela/branding/$(basename "$f")" "$f"
	done
	ln -sf ../usr/lib/os-release /etc/os-release
	: > /etc/legal
	rm -f /etc/update-motd.d/00-header /etc/update-motd.d/10-help-text \
	      /etc/update-motd.d/50-motd-news /etc/update-motd.d/50-landscape-sysinfo \
	      /etc/update-motd.d/91-release-upgrade /etc/update-motd.d/91-contract-ua-esm-status \
	      /etc/update-motd.d/95-hwe-eol

	# --- Sprache, Tastatur, Zeitzone
	locale-gen de_DE.UTF-8 en_US.UTF-8 >/dev/null
	update-locale LANG=de_DE.UTF-8 LANGUAGE=de_DE:de
	cat > /etc/default/keyboard <<-K
	XKBMODEL="pc105"
	XKBLAYOUT="de"
	XKBVARIANT=""
	XKBOPTIONS=""
	BACKSPACE="guess"
	K
	ln -sf /usr/share/zoneinfo/Europe/Berlin /etc/localtime
	echo Europe/Berlin > /etc/timezone
	printf '127.0.0.1\tlocalhost\n127.0.1.1\tvela\n::1\tlocalhost ip6-localhost ip6-loopback\nff02::1\tip6-allnodes\nff02::2\tip6-allrouters\n' > /etc/hosts

	# --- Startbild (Plymouth) mit Vela-Logo
	if [ -d /usr/share/plymouth/themes/spinner ]; then
		cp --update=none /usr/share/plymouth/themes/spinner/*.png /usr/share/plymouth/themes/vela/
		update-alternatives --install /usr/share/plymouth/themes/default.plymouth default.plymouth \
			/usr/share/plymouth/themes/vela/vela.plymouth 200
		update-alternatives --set default.plymouth /usr/share/plymouth/themes/vela/vela.plymouth
	fi

	# --- Bootmenü-Thema „Nordwind“: GRUB-Schriften aus Inter und JetBrains Mono (Liste: tools/marke.py)
	while read -r datei familie quelle groesse; do
		grub-mkfont -n "${familie//_/ }" -s "$groesse" -o "/usr/share/grub/themes/vela/$datei" \
			-r 0x20-0x7E,0xA0-0x17F,0x2010-0x2027,0x2030-0x203A,0x20AC-0x20AC,0x2190-0x2193,0x2500-0x257F \
			"$quelle" 2>/tmp/grub-mkfont.log || { cat /tmp/grub-mkfont.log; exit 1; }
	done < /usr/share/grub/themes/vela/schriften.txt
	rm -f /tmp/grub-mkfont.log

	# --- Einstellungen → Info: dort sind die Ubuntu-Logos fest eingebaut – Vela-Logos an ihre Stelle
	for f in ubuntu-logo-text ubuntu-logo-text-dark; do
		if [ -z "$(dpkg-divert --list "/usr/share/pixmaps/$f.png")" ]; then
			dpkg-divert --local --rename --divert "/usr/share/pixmaps/$f.png.ubuntu" --add "/usr/share/pixmaps/$f.png"
		fi
		install -m644 "/usr/share/vela/branding/vela-${f#ubuntu-}.png" "/usr/share/pixmaps/$f.png"
	done

	# --- Einstellungen: eigener Name für das Dock-Panel
	if [ -f /usr/share/applications/gnome-ubuntu-panel.desktop ]; then
		mkdir -p /usr/local/share/applications
		sed -e '/^Name\[/d' -e '/^Comment\[/d' -e '/^Keywords\[/d' \
		    -e 's/^Name=.*/Name=Dock und Schreibtisch/' \
		    -e 's/^Comment=.*/Comment=Dock, Schreibtischsymbole und Arbeitsflächen anpassen/' \
		    /usr/share/applications/gnome-ubuntu-panel.desktop \
		    > /usr/local/share/applications/gnome-ubuntu-panel.desktop
	fi

	# --- Programme der Basisdistribution ausblenden, die nur deren Dienste bewerben
	mkdir -p /usr/local/share/applications
	for d in software-properties-gtk software-properties-livepatch software-properties-drivers \
	         ubuntu-advantage-desktop-daemon update-manager; do
		[ -f "/usr/share/applications/$d.desktop" ] || continue
		sed -e '/^NoDisplay=/d' -e 's/^\[Desktop Entry\]$/[Desktop Entry]\nNoDisplay=true/' \
			"/usr/share/applications/$d.desktop" > "/usr/local/share/applications/$d.desktop"
	done
	printf '[Desktop Entry]\nType=Application\nName=Vela Linux installieren\nExec=vela-install\nIcon=vela-logo\nNoDisplay=true\n' \
		> /usr/local/share/applications/calamares.desktop
	rm -f /etc/apt/apt.conf.d/20apt-esm-hook.conf
	for u in ua-timer.timer ua-reboot-cmds.service ubuntu-advantage.service apt-news.service esm-cache.service \
	         motd-news.timer motd-news.service; do   # MOTD-Neuigkeiten von Canonical: Skript ist entfernt, Dienst würde sonst bei jedem Start fehlschlagen
		systemctl mask "$u" 2>/dev/null || true
	done

	# --- Anmeldung über GDM (der Paket-Postinst setzt den Link im Chroot nicht)
	echo /usr/sbin/gdm3 > /etc/X11/default-display-manager
	ln -sf /usr/lib/systemd/system/gdm3.service /etc/systemd/system/display-manager.service

	# --- Desktop-Voreinstellungen und Dienste
	dconf update
	glib-compile-schemas /usr/share/glib-2.0/schemas
	systemctl enable vela-flathub.service
	systemctl enable zramswap.service 2>/dev/null || true
	systemctl enable vela-flatpak-update.timer 2>/dev/null || true
	groupadd -f -r gamemode   # GameMode darf Spiele bevorzugen (Installer nimmt Nutzer in die Gruppe auf)
	# --- Firewall: eingehende Verbindungen standardmäßig ablehnen
	[ -f /etc/ufw/ufw.conf ] && sed -i 's/^ENABLED=.*/ENABLED=yes/' /etc/ufw/ufw.conf
	systemctl enable ufw.service 2>/dev/null || true
	# --- Ruhe im Netz: nichts startet von selbst, was Verbindungen aufbaut oder Anschlüsse öffnet
	systemctl disable tor.service 2>/dev/null || true            # Tor nur auf Wunsch: sudo systemctl enable --now tor
	systemctl disable cups-browsed.service 2>/dev/null || true   # Netzwerkdrucker-Suche nur auf Wunsch (Drucken per USB und manuell bleibt)
	# Avahi sucht weiter nach Geräten im Netz (.local), kündigt diesen Rechner aber nicht mehr an
	[ -f /etc/avahi/avahi-daemon.conf ] && sed -i 's/^#\?disable-publishing=.*/disable-publishing=yes/' /etc/avahi/avahi-daemon.conf
	# Der MIDI-Synthesizer FluidSynth (kommt mit Lutris) startete bei jeder Anmeldung: rund 180 MB Arbeitsspeicher
	# und ein offener Anschluss (TCP 9800). Nur auf Wunsch: systemctl --user enable --now fluidsynth
	systemctl --global disable fluidsynth.service 2>/dev/null || true
	# Leiste und Meldungsdienst gehören zu Vela Desktop, der sie selbst startet; in GNOME scheiterten sie bei jeder Anmeldung
	systemctl --global disable waybar.service mako.service 2>/dev/null || true
	# --- Schneller Start: nicht auf das Netzwerk warten, Hintergrund-Updates erst nach dem Hochfahren
	systemctl disable NetworkManager-wait-online.service 2>/dev/null || true
	systemctl mask systemd-networkd-wait-online.service 2>/dev/null || true
	mkdir -p /usr/local/share/applications /etc/xdg/autostart
	for a in org.gnome.Software org.gnome.Evolution-alarm-notify; do   # starten erst bei Bedarf
		[ -f "/etc/xdg/autostart/$a.desktop" ] && dpkg-divert --local --rename --divert "/etc/xdg/autostart/$a.desktop.aus" --add "/etc/xdg/autostart/$a.desktop" >/dev/null || true
	done
	update-desktop-database -q /usr/share/applications || true
	gtk-update-icon-cache -q -f /usr/share/icons/hicolor || true
	EOF
}

s_cleanup() {
	mount_chroot
	# Initramfs mit Casper (Live-Start) und Vela-Startbild neu erzeugen
	in_chroot update-initramfs -u -k all
	in_chroot apt-get clean
	lokaler_proxy_aus
	write_sources "$TARGET_MIRROR" "$SECURITY_MIRROR"
	rm -f "$C/etc/apt/apt.conf.d/99vela-build" "$C/usr/sbin/policy-rc.d"
	rm -rf "$C"/var/lib/apt/lists/* "$C"/var/cache/apt/*.bin
	umount_chroot
	rm -f "$C/etc/resolv.conf"
	ln -s ../run/systemd/resolve/stub-resolv.conf "$C/etc/resolv.conf"
	: > "$C/etc/machine-id"
	rm -f "$C/var/lib/dbus/machine-id"
	rm -rf "$C"/tmp/* "$C"/var/tmp/* "$C"/root/.bash_history "$C"/var/crash/*
	find "$C/var/log" -type f -exec truncate -s 0 {} +
}

s_iso() {
	umount_chroot
	rm -rf "$ISO"
	mkdir -p "$ISO"/{casper,.disk,EFI/boot,boot/grub/i386-pc,boot/grub/fonts,vela/pool}

	say "  Kernel und Initramfs"
	# Ubuntu-signierter Kernel (startet immer, auch mit Secure Boot) und der Vela-Kernel
	local kver vver
	kver=$(ls "$C"/boot/vmlinuz-*-generic | sed 's|.*/vmlinuz-||' | sort -V | tail -1)
	cp "$C/boot/vmlinuz-$kver" "$ISO/casper/vmlinuz"
	cp "$C/boot/initrd.img-$kver" "$ISO/casper/initrd"
	vver=$(ls "$C"/boot/vmlinuz-*-vela 2>/dev/null | sed 's|.*/vmlinuz-||' | sort -V | tail -1)
	if [ -n "$vver" ]; then
		cp "$C/boot/vmlinuz-$vver" "$ISO/casper/vmlinuz-vela"
		cp "$C/boot/initrd.img-$vver" "$ISO/casper/initrd-vela"
	fi
	echo "   Kernel: ${vver:-–} (Vela), $kver (signierter Ersatz)"

	say "  Paketliste und Größe"
	chroot "$C" dpkg-query -W --showformat='${binary:Package}\t${Version}\n' > "$ISO/casper/filesystem.manifest"
	du -sx --block-size=1 "$C" | cut -f1 > "$ISO/casper/filesystem.size"
	cp "$WORK"/pool/*.deb "$ISO/vela/pool/"

	say "  SquashFS komprimieren (dauert)"
	# zstd entpackt um ein Vielfaches schneller als xz → Live-System und Installation laufen flüssiger
	local comp=(-comp zstd -Xcompression-level 19 -b 1M)
	[ "$FAST" = 1 ] && comp=(-comp zstd -Xcompression-level 6 -b 1M)
	mksquashfs "$C" "$ISO/casper/filesystem.squashfs" -noappend "${comp[@]}" \
		-wildcards -e 'proc/*' 'sys/*' 'dev/*' 'run/*' 'tmp/*' 'var/tmp/*'

	say "  Datenträgerkennung"
	echo "Vela Linux $VERSION LTS \"$CODENAME_PRETTY\" - Release amd64 ($(date +%Y%m%d))" > "$ISO/.disk/info"
	touch "$ISO/.disk/base_installable"
	echo "full_cd/single" > "$ISO/.disk/cd_type"

	say "  Bootmenü (GRUB)"
	cp "$C/usr/share/grub/unicode.pf2" "$ISO/boot/grub/fonts/"
	cp "$C"/usr/lib/grub/i386-pc/*.mod "$C"/usr/lib/grub/i386-pc/*.lst "$ISO/boot/grub/i386-pc/"
	mkdir -p "$ISO/boot/grub/themes"
	cp -r "$C/usr/share/grub/themes/vela" "$ISO/boot/grub/themes/vela"
	ls "$ISO"/boot/grub/themes/vela/*.pf2 >/dev/null || die "GRUB-Schriften fehlen (Schritt configure)"
	cat > "$ISO/boot/grub/grub.cfg" <<-'EOF'
	set default=0
	set timeout=8
	set timeout_style=menu
	# Grafisches Bootmenü „Nordwind“ (UEFI und BIOS); ohne Grafikmodus bleibt das Textmenü
	# BIOS: höchste gängige Auflösung, die die Grafikkarte anbietet; UEFI: die des Bildschirms
	if [ "$grub_platform" = "pc" ]; then
		insmod all_video
		set gfxmode=1920x1080,1600x900,1366x768,1280x800,1280x720,1024x768,auto
	else
		set gfxmode=auto
	fi
	insmod gfxterm
	insmod gfxmenu
	insmod png
	insmod jpeg
	if loadfont unicode; then
		if terminal_output gfxterm; then
			set vt=/boot/grub/themes/vela
			loadfont $vt/inter-14.pf2
			loadfont $vt/inter-16.pf2
			loadfont $vt/inter-medium-20.pf2
			loadfont $vt/inter-semibold-20.pf2
			loadfont $vt/mono-16.pf2
			set theme=$vt/theme.txt
			export theme
		fi
	fi
	set color_normal=light-gray/black
	set color_highlight=black/light-gray
	set menu_color_normal=light-gray/black
	set menu_color_highlight=black/light-gray

	# Vela-Kernel; mit aktivem Secure Boot der von Ubuntu signierte Ersatzkernel
	set vk=/casper/vmlinuz
	set vi=/casper/initrd
	if [ -e /casper/vmlinuz-vela -a "$lockdown" != "y" ]; then
		set vk=/casper/vmlinuz-vela
		set vi=/casper/initrd-vela
	fi

	menuentry "Vela Linux ausprobieren oder installieren" {
		set gfxpayload=keep
		linux	$vk boot=casper locale=de_DE.UTF-8 quiet splash ---
		initrd	$vi
	}
	menuentry "Vela Linux im Arbeitsspeicher (schneller, ab 8 GB RAM)" {
		set gfxpayload=keep
		linux	$vk boot=casper toram locale=de_DE.UTF-8 quiet splash ---
		initrd	$vi
	}
	menuentry "Vela Linux (sichere Grafik)" {
		set gfxpayload=keep
		linux	$vk boot=casper locale=de_DE.UTF-8 nomodeset quiet splash ---
		initrd	$vi
	}
	menuentry "Vela Linux (English)" {
		set gfxpayload=keep
		linux	$vk boot=casper locale=en_US.UTF-8 keyboard-configuration/layoutcode=us quiet splash ---
		initrd	$vi
	}
	menuentry "Vela Linux (Ersatzkernel: ältere Prozessoren, Secure Boot)" {
		set gfxpayload=keep
		linux	/casper/vmlinuz boot=casper locale=de_DE.UTF-8 quiet splash ---
		initrd	/casper/initrd
	}
	if [ "$grub_platform" = "efi" ]; then
		menuentry "Vom nächsten Laufwerk starten" {
			exit 1
		}
		menuentry "UEFI-Firmware-Einstellungen" {
			fwsetup
		}
	fi
	menuentry "Neu starten" {
		reboot
	}
	menuentry "Ausschalten" {
		halt
	}
	EOF

	# BIOS: GRUB-Kern, der das ISO über /.disk/info findet
	cat > "$C/tmp/grub-bios.cfg" <<-'EOF'
	search --no-floppy --set=root --file /.disk/info
	set prefix=($root)/boot/grub
	configfile ($root)/boot/grub/grub.cfg
	EOF
	chroot "$C" grub-mkimage -O i386-pc -o /tmp/core.img -p /boot/grub -c /tmp/grub-bios.cfg \
		biosdisk iso9660 part_msdos part_gpt search search_fs_file normal configfile linux echo test
	cat "$C/usr/lib/grub/i386-pc/cdboot.img" "$C/tmp/core.img" > "$ISO/boot/grub/i386-pc/eltorito.img"
	cp "$C/usr/lib/grub/i386-pc/boot_hybrid.img" "$WORK/boot_hybrid.img"
	rm -f "$C/tmp/core.img" "$C/tmp/grub-bios.cfg"

	# UEFI: signierte Kette shim → GRUB (Secure Boot)
	local shim grub mm
	shim=$(first_of "$C"/usr/lib/shim/shimx64.efi.signed.latest "$C"/usr/lib/shim/shimx64.efi.signed)
	grub=$(first_of "$C"/usr/lib/grub/x86_64-efi-signed/gcdx64.efi.signed "$C"/usr/lib/grub/x86_64-efi-signed/grubx64.efi.signed)
	mm=$(first_of "$C"/usr/lib/shim/mmx64.efi.signed "$C"/usr/lib/shim/mmx64.efi)
	[ -n "$shim" ] && [ -n "$grub" ] || die "shim/GRUB (signiert) nicht gefunden"
	cp "$shim" "$ISO/EFI/boot/bootx64.efi"
	cp "$grub" "$ISO/EFI/boot/grubx64.efi"
	[ -n "$mm" ] && cp "$mm" "$ISO/EFI/boot/mmx64.efi"
	rm -f "$WORK/efiboot.img"
	truncate -s 16M "$WORK/efiboot.img"
	mkfs.vfat -n VELA_EFI "$WORK/efiboot.img" >/dev/null
	mmd -i "$WORK/efiboot.img" ::/EFI ::/EFI/boot
	mcopy -i "$WORK/efiboot.img" "$ISO"/EFI/boot/*.efi ::/EFI/boot/

	say "  Prüfsummen"
	(cd "$ISO" && find . -type f ! -name md5sum.txt ! -name eltorito.img -print0 | sort -z | xargs -0 md5sum > md5sum.txt)

	say "  ISO schreiben"
	local iso_file="$OUT/vela-linux-$VERSION-amd64.iso"
	rm -f "$iso_file"
	xorriso -as mkisofs -r -V "Vela Linux $VERSION amd64" -o "$iso_file" \
		-J -joliet-long -l -iso-level 3 \
		--grub2-mbr "$WORK/boot_hybrid.img" \
		-partition_offset 16 --mbr-force-bootable \
		-append_partition 2 28732ac11ff8d211ba4b00a0c93ec93b "$WORK/efiboot.img" \
		-appended_part_as_gpt \
		-iso_mbr_part_type a2a0d0ebe5b9334487c068b6b72699c7 \
		-c /boot.catalog \
		-b /boot/grub/i386-pc/eltorito.img -no-emul-boot -boot-load-size 4 -boot-info-table --grub2-boot-info \
		-eltorito-alt-boot \
		-e '--interval:appended_partition_2:::' -no-emul-boot \
		"$ISO"
	(cd "$OUT" && sha256sum "$(basename "$iso_file")" > "$(basename "$iso_file").sha256")
	say "Fertig: $iso_file ($(du -h "$iso_file" | cut -f1))"
}

# --- Ablauf ------------------------------------------------------------------
if [ "${CLEAN:-0}" = 1 ]; then
	say "Räume altes Arbeitsverzeichnis auf"
	umount_chroot
	rm -rf "$WORK"
fi
mkdir -p "$WORK" "$OUT"
say "Vela Linux $VERSION – Profile: $PROFILES$( [ $FAST = 1 ] && echo ' (schnell)')"
stage bootstrap s_bootstrap
stage apt       s_apt
stage base      s_base
stage profiles  s_profiles
stage kernel    s_kernel
stage overlay   s_overlay
stage configure s_configure
stage cleanup   s_cleanup
s_iso
