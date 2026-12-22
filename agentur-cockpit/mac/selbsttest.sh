#!/bin/bash
# Startet das fertige Programm mit Testdaten und prueft es. Aufruf: mac/selbsttest.sh <Ordner fuer Ergebnisse>
set -u
cd "$(dirname "$0")/.."
aus="${1:?Ordner fehlt}"; mkdir -p "$aus"; aus="$(cd "$aus" && pwd)"
app="$PWD/dist/Agentur-Cockpit.app/Contents"
daten="$(mktemp -d)"
DATA_DIR="$daten" "$app/Helpers/node" --disable-warning=ExperimentalWarning scripts/testdaten.mjs || exit 1
stimme="$(say -v '?' | awk '/de_DE/ {print $1; exit}')"
[ -n "$stimme" ] && say -v "$stimme" -o "$aus/stimme.aiff" "Interesse an der Online-Buchung. Bitte am Dienstag noch einmal anrufen."
DATA_DIR="$daten" PORT=34400 COCKPIT_LAUT=1 "$app/MacOS/Agentur-Cockpit" --selbsttest "$aus" 2> "$aus/protokoll.txt" &
pid=$!
# Bildschirmfotos macht die Shell: Sie hat auf GitHub die Erlaubnis dazu
while kill -0 $pid 2>/dev/null; do
  for wunsch in "$aus"/*.bitte; do
    [ -e "$wunsch" ] || continue
    screencapture -x "${wunsch%.bitte}.png"; rm -f "$wunsch"
  done
  sleep 0.1
done
wait $pid; ende=$?
echo "--- Protokoll"; tail -60 "$aus/protokoll.txt"
echo "--- Ende mit $ende"
# Mit dem Programm muss auch sein Server zu Ende sein
if curl -s -m 2 -o /dev/null http://127.0.0.1:34400/health; then echo "FEHLER Der Server laeuft noch"; ende=4; fi
[ $ende -eq 0 ] && [ -f "$aus/ergebnis.json" ] && grep -q '"fehler" : 0' "$aus/ergebnis.json"
