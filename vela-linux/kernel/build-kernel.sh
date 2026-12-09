#!/bin/bash
# Baut den Vela-Kernel aus dem Ubuntu-HWE-Quellcode mit eigener Konfiguration (kernel/vela.config).
#
#   build-kernel.sh BASISKONFIG QUELLVERSION AUSGABE [ARBEITSVERZEICHNIS]
#     BASISKONFIG   /boot/config-… des Ubuntu-Kernels, auf dem aufgebaut wird
#     QUELLVERSION  Version des Quellpakets linux-hwe-…, z. B. 7.0.0-44.44~24.04.1
#     AUSGABE       Verzeichnis für linux-image-/linux-headers-Pakete und vela-mok.der
#
# Der Kernel wird für Secure Boot mit einem Schlüssel signiert, der nur für diesen Bau existiert;
# der private Teil wird danach gelöscht. Das Zertifikat (vela-mok.der) lässt sich als MOK eintragen.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
BASE=$1; SRCVER=$2; OUT=$3; W=${4:-$OUT/../kernel-build}
SRCPKG=${SRCPKG:-linux-hwe-7.0}
JOBS=${JOBS:-$(nproc)}
say() { printf '\033[1;36m==>\033[0m \033[1m%s\033[0m\n' "$*"; }
mkdir -p "$OUT" "$W"; OUT=$(cd "$OUT" && pwd); W=$(cd "$W" && pwd)

need=(); for t in gcc make gawk bc bison flex sbsign openssl dpkg-source rsync cpio zstd; do command -v $t >/dev/null || need+=($t); done
[ -e /usr/include/libelf.h ] || need+=(libelf-dev); [ -e /usr/include/openssl/ssl.h ] || need+=(libssl-dev)
command -v dh >/dev/null || need+=(debhelper)
if [ ${#need[@]} -gt 0 ]; then
	say "Bauwerkzeuge installieren"
	DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends build-essential bc bison flex libelf-dev libssl-dev \
		debhelper gawk kmod cpio rsync zstd sbsigntool openssl dpkg-dev python3 >/dev/null
fi

if [ ! -d "$W/linux" ]; then
	say "Quellcode $SRCPKG $SRCVER holen"
	mkdir -p "$W/apt/lists/partial" "$W/apt/archives/partial" "$W/dl"
	M=${KMIRROR:-https://mirrors.edge.kernel.org/ubuntu}
	printf 'deb-src %s noble-updates main\ndeb-src %s noble-security main\n' "$M" "$M" > "$W/apt/sources.list"
	O=(-o Dir::Etc::sourcelist="$W/apt/sources.list" -o Dir::Etc::sourceparts=/dev/null -o Dir::State::lists="$W/apt/lists"
	   -o Dir::Cache::archives="$W/apt/archives" -o APT::Sandbox::User=root)
	apt-get "${O[@]}" update >/dev/null
	( cd "$W/dl" && apt-get "${O[@]}" source --download-only "$SRCPKG=$SRCVER" >/dev/null )
	dpkg-source --no-check -x "$W"/dl/*.dsc "$W/linux" >/dev/null
	# Die Ubuntu-Paketierung wird nicht gebraucht; »make bindeb-pkg« erzeugt eine eigene
	( cd "$W/linux" && find . -maxdepth 1 -name 'debian*' -exec rm -r {} + )
fi
cd "$W/linux"

say "Konfiguration: Ubuntu-Basis + kernel/vela.config"
cp "$BASE" .config
grep -v '^\s*#' "$HERE/vela.config" | sed '/^\s*$/d' | while read -r zeile; do eval "scripts/config $zeile"; done
make olddefconfig >/dev/null
for pruef in CONFIG_PREEMPT=y CONFIG_DEFAULT_TCP_CONG=\"bbr\" CONFIG_BTRFS_FS=y CONFIG_BLK_DEV_NVME=y CONFIG_MODULE_SIG_ALL=y 'CONFIG_LOCALVERSION="-vela"'; do
	grep -qxF "$pruef" .config || { echo "Konfiguration nicht übernommen: $pruef" >&2; exit 1; }
done
cp .config "$OUT/config-vela"

say "Kernel bauen (${JOBS} Prozesse – dauert je nach Rechner 1 bis 3 Stunden)"
REL=$(make -s kernelrelease)
find .. -maxdepth 1 -name '*.deb' -delete
make -j"$JOBS" bindeb-pkg KDEB_PKGVERSION="$REL-1" DPKG_FLAGS=-d > "$W/build.log" 2>&1 || { tail -40 "$W/build.log"; exit 1; }

say "Für Secure Boot signieren"
K=$(mktemp -d)
openssl req -new -x509 -newkey rsa:2048 -nodes -days 3650 -sha256 -subj "/CN=Vela Linux Kernel $(date +%Y-%m-%d)/" \
	-addext "extendedKeyUsage=codeSigning" -keyout "$K/mok.key" -out "$K/mok.pem" 2>/dev/null
openssl x509 -in "$K/mok.pem" -outform DER -out "$OUT/vela-mok.der"
img=$(ls ../linux-image-"$REL"_*.deb)
dpkg-deb -R "$img" "$K/img"
sbsign --key "$K/mok.key" --cert "$K/mok.pem" --output "$K/img/boot/vmlinuz-$REL" "$K/img/boot/vmlinuz-$REL" 2>/dev/null
sbverify --cert "$K/mok.pem" "$K/img/boot/vmlinuz-$REL" >/dev/null
dpkg-deb -b "$K/img" "$OUT/$(basename "$img")" >/dev/null
cp ../linux-headers-"$REL"_*.deb "$OUT/"
rm -r "$K"                       # privater Schlüssel ist damit gelöscht
echo "$REL" > "$OUT/kernelrelease"
say "Fertig: $REL → $OUT"
ls -la "$OUT"
