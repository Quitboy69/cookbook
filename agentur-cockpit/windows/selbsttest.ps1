# Installiert das Programm, startet es mit Testdaten, prueft es und raeumt wieder auf.
# Aufruf: windows/selbsttest.ps1 <Ordner fuer Ergebnisse>
param([Parameter(Mandatory)][string]$Aus)
$ErrorActionPreference = 'Stop'
$Aus = (New-Item -ItemType Directory -Force $Aus).FullName
$setup = Resolve-Path "$PSScriptRoot/../dist/Agentur-Cockpit-Windows-Setup.exe"
$ordner = "$env:LOCALAPPDATA\Programs\Agentur-Cockpit"
$exe = "$ordner\Agentur-Cockpit.exe"
$fehler = 0
function Pruefe([string]$Name, [bool]$Gut) { if ($Gut) { Write-Host "OK     $Name" } else { Write-Host "FEHLER $Name"; $script:fehler++ } }
function Installiere([string]$Log) { (Start-Process $setup "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /LOG=`"$Aus\$Log`"" -Wait -PassThru).ExitCode }

Pruefe 'Installation' ((Installiere 'setup.txt') -eq 0 -and (Test-Path $exe))
$env:DATA_DIR = "$env:RUNNER_TEMP\testdaten"
$env:PORT = '34400'
& "$ordner\server\node.exe" --disable-warning=ExperimentalWarning "$PSScriptRoot/../scripts/testdaten.mjs"
if ($LASTEXITCODE -ne 0) { throw 'Testdaten fehlen' }

$p = Start-Process $exe "--selbsttest `"$Aus`"" -PassThru
$null = $p.Handle
if (-not $p.WaitForExit(200000)) { $p.Kill(); Pruefe 'Selbsttest endet' $false }
if (Test-Path "$Aus\ergebnis.txt") { Get-Content -Encoding utf8 "$Aus\ergebnis.txt" }
Pruefe 'Selbsttest' ($p.ExitCode -eq 0 -and (Test-Path "$Aus\ergebnis.txt"))

# Update, waehrend das Cockpit laeuft
$p = Start-Process $exe '--still' -PassThru
$null = $p.Handle
Start-Sleep 12
$kind = @(Get-CimInstance Win32_Process -Filter "ParentProcessId=$($p.Id) AND Name='node.exe'").ProcessId
Pruefe 'Startet still' (-not $p.HasExited -and $kind.Count -eq 1)
Pruefe 'Update beendet das laufende Cockpit' ((Installiere 'update.txt') -eq 0 -and $p.WaitForExit(5000))
Start-Sleep 1
Pruefe 'Auch der Server ist beendet' ($kind.Count -eq 1 -and -not (Get-Process -Id $kind[0] -ErrorAction SilentlyContinue))

Copy-Item "$env:LOCALAPPDATA\Agentur-Cockpit\Protokoll.txt" "$Aus\protokoll.txt" -ErrorAction SilentlyContinue
Start-Process "$ordner\unins000.exe" '/VERYSILENT /SUPPRESSMSGBOXES' -Wait
Start-Sleep 2
Pruefe 'Deinstallation' (-not (Test-Path $exe))
Pruefe 'Daten bleiben erhalten' (Test-Path "$env:DATA_DIR\cockpit.db")
Write-Host '--- Protokoll'
Get-Content -Encoding utf8 "$Aus\protokoll.txt" -Tail 60 -ErrorAction SilentlyContinue
exit $fehler
