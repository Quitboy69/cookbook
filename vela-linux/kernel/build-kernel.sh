#!/bin/bash
# Baut den Vela-Kernel aus dem Ubuntu-HWE-Quellcode mit eigener Konfiguration (kernel/vela.config).
#
#   build-kernel.sh BASISKONFIG QUELLVERSION AUSGABE [ARBEITSVERZEICHNIS]
#     BASISKONFIG   /boot/config-… des Ubuntu-Kernels, auf dem aufgebaut wird
#     QUELLVERSION  Version des Quellpakets linux-hwe-…, z. B. 7.0.0-44.44~24.04.1
#     AUSGABE       Verzeichnis für linux-image-/linux-headers-Pakete und vela-mok.der
#
# Übersetzt wird für x86-64-v3 (AVX2/BMI2/FMA/MOVBE: Intel ab Haswell 2013, AMD ab Excavator/Zen),
# abgestimmt auf Skylake/Kaby Lake (EliteBook 850 G5). Ältere CPUs starten den Ersatzkernel.
# Anders einstellen mit z. B.  VELA_KCFLAGS="-march=x86-64-v2 -mtune=generic"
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
for pruef in CONFIG_PREEMPT=y CONFIG_DEFAULT_TCP_CONG=\"bbr\" CONFIG_BTRFS_FS=y CONFIG_BLK_DEV_NVME=y CONFIG_MODULE_SIG_ALL=y \
	'CONFIG_LOCALVERSION="-vela"' CONFIG_NR_CPUS=256 CONFIG_NTSYNC=y; do
	grep -qxF "$pruef" .config || { echo "Konfiguration nicht übernommen: $pruef" >&2; exit 1; }
done
grep -q '^CONFIG_X86_NATIVE_CPU=y' .config && { echo "X86_NATIVE_CPU würde für den Baurechner optimieren" >&2; exit 1; }
cp .config "$OUT/config-vela"

# Compiler-Optimierung: KCFLAGS steht in KBUILD_CFLAGS hinter -march=x86-64 und gewinnt damit.
# Vektorbefehle bleiben im Kernel aus (-mno-sse/-mno-avx), es geht um BMI1/2, LZCNT, MOVBE, POPCNT.
export KCFLAGS=${VELA_KCFLAGS:--march=x86-64-v3 -mtune=skylake}
say "Kernel bauen (${JOBS} Prozesse, ${KCFLAGS} – dauert je nach Rechner 1 bis 3 Stunden)"
REL=$(make -s kernelrelease)
find .. -maxdepth 1 -name '*.deb' -delete
# Paketversion steigt mit jedem Bau, damit apt einen neueren Vela-Kernel als Aktualisierung erkennt
make -j"$JOBS" bindeb-pkg KDEB_PKGVERSION="$REL-$(date -u +%Y%m%d%H%M)" DPKG_FLAGS=-d > "$W/build.log" 2>&1 || { tail -40 "$W/build.log"; exit 1; }
grep -q -- "${KCFLAGS%% *}" kernel/sched/.core.o.cmd || { echo "Compiler-Optionen nicht angekommen: $KCFLAGS" >&2; exit 1; }

say "Für Secure Boot signieren"
K=$(mktemp -d)
openssl req -new -x509 -newkey rsa:2048 -nodes -days 3650 -sha256 -subj "/CN=Vela Linux Kernel $(date +%Y-%m-%d)/" \
	-addext "extendedKeyUsage=codeSigning" -keyout "$K/mok.key" -out "$K/mok.pem" 2>/dev/null
openssl x509 -in "$K/mok.pem" -outform DER -out "$OUT/vela-mok.der"
img=$(ls ../linux-image-"$REL"_*.deb)
rm -f "$OUT"/linux-image-*.deb "$OUT"/linux-headers-*.deb   # Pakete älterer Bauläufe
dpkg-deb -R "$img" "$K/img"
sbsign --key "$K/mok.key" --cert "$K/mok.pem" --output "$K/img/boot/vmlinuz-$REL" "$K/img/boot/vmlinuz-$REL" 2>/dev/null
sbverify --cert "$K/mok.pem" "$K/img/boot/vmlinuz-$REL" >/dev/null
dpkg-deb -b "$K/img" "$OUT/$(basename "$img")" >/dev/null
cp ../linux-headers-"$REL"_*.deb "$OUT/"
rm -r "$K"                       # privater Schlüssel ist damit gelöscht
echo "$REL" > "$OUT/kernelrelease"
echo "$KCFLAGS" | sed 's/-march=/CPU-Stufe /; s/ -mtune=/, abgestimmt auf /' > "$OUT/optimierung"
say "Fertig: $REL → $OUT"
ls -la "$OUT"
