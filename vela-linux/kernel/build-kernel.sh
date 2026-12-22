#!/bin/bash
# Baut den Vela-Kernel aus dem Debian-Quellcode mit eigener Konfiguration (kernel/vela.config).
#
#   build-kernel.sh BASISKONFIG QUELLPAKET QUELLVERSION AUSGABE [ARBEITSVERZEICHNIS]
#     BASISKONFIG   /boot/config-… des Debian-Kernels, auf dem aufgebaut wird
#     QUELLPAKET    Debian-Quellpaket des Kernels, normalerweise »linux«
#     QUELLVERSION  dessen Version, z. B. 7.3.4-1~bpo13+1 (trixie-backports)
#     AUSGABE       Verzeichnis für linux-image-/linux-headers-Pakete und vela-mok.der
#
# Läuft in einer Debian-13-Umgebung: build.sh legt dafür ein eigenes Chroot an, damit Kernel und
# Systemcompiler zusammenpassen (DKMS-Module wie der NVIDIA-Treiber bauen später mit demselben gcc).
#
# Übersetzt wird für x86-64-v3 (AVX2/BMI2/FMA/MOVBE: Intel ab Haswell 2013, AMD ab Excavator/Zen),
# abgestimmt auf Skylake/Kaby Lake (EliteBook 850 G5). Ältere CPUs starten den Debian-Kernel.
# Anders einstellen mit z. B.  VELA_KCFLAGS="-march=x86-64-v2 -mtune=generic"
#
# Der Kernel wird für Secure Boot mit einem Schlüssel signiert, der nur für diesen Bau existiert;
# der private Teil wird danach gelöscht. Das Zertifikat (vela-mok.der) lässt sich als MOK eintragen.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
BASE=$1; SRCPKG=$2; SRCVER=$3; OUT=$4; W=${5:-$OUT/../kernel-build}
JOBS=${JOBS:-$(nproc)}
SUITE=${SUITE:-trixie}
M=${KMIRROR:-http://deb.debian.org/debian}
S=${KSECMIRROR:-http://security.debian.org/debian-security}
say() { printf '\033[1;36m==>\033[0m \033[1m%s\033[0m\n' "$*"; }
mkdir -p "$OUT" "$W"; OUT=$(cd "$OUT" && pwd); W=$(cd "$W" && pwd)

# dh_listpackages & Co. (debhelper): »make bindeb-pkg« braucht sie seit Linux 6.x zum Paketieren
need=(); for t in gcc make gawk bc bison flex sbsign openssl dpkg-source rsync cpio zstd xz dh_listpackages; do command -v $t >/dev/null || need+=($t); done
[ -e /usr/include/libelf.h ] || need+=(libelf-dev); [ -e /usr/include/openssl/ssl.h ] || need+=(libssl-dev)
if [ ${#need[@]} -gt 0 ]; then
	say "Bauwerkzeuge installieren (${need[*]})"
	apt-get update >/dev/null
	DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends build-essential bc bison flex libelf-dev libssl-dev \
		gawk kmod cpio rsync zstd xz-utils sbsigntool openssl dpkg-dev debhelper python3 ca-certificates >/dev/null
fi

# Quellcode holen – erneut, sobald sich die Debian-Version geändert hat
if [ "$(cat "$W/linux/.vela-quelle" 2>/dev/null)" != "$SRCPKG $SRCVER" ]; then
	say "Quellcode $SRCPKG $SRCVER holen (Debian, mit dessen Patches)"
	rm -rf "$W/linux" "$W/dl" "$W/apt"
	mkdir -p "$W/apt/lists/partial" "$W/apt/archives/partial" "$W/dl"
	K=/usr/share/keyrings/debian-archive-keyring.gpg
	{
		for s in "$SUITE" "$SUITE-updates" "$SUITE-backports"; do echo "deb-src [signed-by=$K] $M $s main"; done
		echo "deb-src [signed-by=$K] $S $SUITE-security main"
	} > "$W/apt/sources.list"
	O=(-o Dir::Etc::sourcelist="$W/apt/sources.list" -o Dir::Etc::sourceparts=/dev/null -o Dir::State::lists="$W/apt/lists"
	   -o Dir::Cache::archives="$W/apt/archives" -o APT::Sandbox::User=root)
	apt-get "${O[@]}" update >/dev/null
	# apt prüft die Signatur der Paketquelle und die Prüfsummen aller Dateien des Quellpakets
	( cd "$W/dl" && apt-get "${O[@]}" source --download-only "$SRCPKG=$SRCVER" >/dev/null )
	dpkg-source --no-check -x "$W"/dl/*.dsc "$W/linux" >/dev/null
	# Die Debian-Paketierung wird nicht gebraucht; »make bindeb-pkg« erzeugt eine eigene
	rm -r "$W/linux/debian" "$W/dl"
	echo "$SRCPKG $SRCVER" > "$W/linux/.vela-quelle"
fi
cd "$W/linux"

say "Konfiguration: Debian-Basis + kernel/vela.config"
cp "$BASE" .config
grep -v '^\s*#' "$HERE/vela.config" | sed '/^\s*$/d' | while read -r zeile; do eval "scripts/config $zeile"; done
make olddefconfig >/dev/null
for pruef in CONFIG_PREEMPT=y CONFIG_DEFAULT_TCP_CONG=\"bbr\" CONFIG_BTRFS_FS=y CONFIG_BLK_DEV_NVME=y CONFIG_MODULE_SIG_ALL=y \
	'CONFIG_LOCALVERSION="-vela"' CONFIG_HZ=1000 CONFIG_RCU_LAZY=y CONFIG_NR_CPUS=256 CONFIG_NTSYNC=y 'CONFIG_SYSTEM_TRUSTED_KEYS=""'; do
	grep -qxF "$pruef" .config || { echo "Konfiguration nicht übernommen: $pruef" >&2; exit 1; }
done
grep -q '^CONFIG_X86_NATIVE_CPU=y' .config && { echo "X86_NATIVE_CPU würde für den Baurechner optimieren" >&2; exit 1; }
cp .config "$OUT/config-vela"
# Nur die Konfiguration prüfen (Minuten statt Stunden): VELA_NUR_KONFIG=1 build-kernel.sh …
[ -z "${VELA_NUR_KONFIG:-}" ] || { say "Konfiguration geprüft, kein Bau (VELA_NUR_KONFIG)"; exit 0; }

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
dpkg-deb --root-owner-group -b "$K/img" "$OUT/$(basename "$img")" >/dev/null
cp ../linux-headers-"$REL"_*.deb "$OUT/"
rm -r "$K"                       # privater Schlüssel ist damit gelöscht
rm -f certs/signing_key.pem      # ebenso der Schlüssel, mit dem die Module signiert wurden
echo "$REL" > "$OUT/kernelrelease"
echo "$SRCPKG $SRCVER" > "$OUT/quelle"
echo "$KCFLAGS" | sed 's/-march=/CPU-Stufe /; s/ -mtune=/, abgestimmt auf /' > "$OUT/optimierung"
say "Fertig: $REL → $OUT"
ls -la "$OUT"
