; Installationsdatei fuer Windows (Inno Setup 6). Installiert ohne Administratorrechte fuer das eigene Benutzerkonto.
; Die Daten des Cockpits liegen getrennt davon in C:\Users\<Name>\Agentur-Cockpit und bleiben bei Update und Deinstallation.
#define Clients "Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"

[Setup]
AppId={{6F0D5C1E-3B7A-4E56-9C0B-2A41D7C8E905}
AppName=Agentur-Cockpit
AppVersion={#Version}
AppPublisher=vollgebucht
AppPublisherURL=https://vollgebucht.com
VersionInfoVersion={#Version}
DefaultDirName={localappdata}\Programs\Agentur-Cockpit
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
DisableProgramGroupPage=yes
DisableDirPage=yes
DisableReadyPage=yes
DisableWelcomePage=no
ShowLanguageDialog=no
WizardStyle=modern
WizardImageFile=..\dist\windows-bau\seite-*.bmp
WizardSmallImageFile=..\dist\windows-bau\klein-*.bmp
SetupIconFile=..\desktop\icon.ico
UninstallDisplayIcon={app}\Agentur-Cockpit.exe
OutputDir=..\dist
OutputBaseFilename=Agentur-Cockpit-Windows-Setup
Compression=lzma2/max
SolidCompression=yes
; Laeuft das Cockpit noch, beendet das Setup es fuer das Update
CloseApplications=force
RestartApplications=no

[Languages]
Name: "de"; MessagesFile: "compiler:Languages\German.isl"
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "tr"; MessagesFile: "compiler:Languages\Turkish.isl"

[Tasks]
Name: "desktop"; Description: "{cm:CreateDesktopIcon}"

[InstallDelete]
Type: filesandordirs; Name: "{app}\server"

[Files]
Source: "..\dist\windows\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\dist\cache\MicrosoftEdgeWebview2Setup.exe"; DestDir: "{tmp}"; Flags: deleteafterinstall; Check: NeedsWebView2

[Icons]
Name: "{autoprograms}\Agentur-Cockpit"; Filename: "{app}\Agentur-Cockpit.exe"
Name: "{autodesktop}\Agentur-Cockpit"; Filename: "{app}\Agentur-Cockpit.exe"; Tasks: desktop

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: none; ValueName: "Agentur-Cockpit"; Flags: dontcreatekey uninsdeletevalue
Root: HKCU; Subkey: "Software\Agentur-Cockpit"; Flags: dontcreatekey uninsdeletekey

[Run]
Filename: "{tmp}\MicrosoftEdgeWebview2Setup.exe"; Parameters: "/silent /install"; StatusMsg: "Microsoft Edge WebView2 ..."; Check: NeedsWebView2
Filename: "{app}\Agentur-Cockpit.exe"; Description: "{cm:LaunchProgram,Agentur-Cockpit}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
Type: filesandordirs; Name: "{localappdata}\Agentur-Cockpit"

[Code]
function NeedsWebView2: Boolean;
var Found: String;
begin
  Result := not ((RegQueryStringValue(HKLM32, 'SOFTWARE\{#Clients}', 'pv', Found) or RegQueryStringValue(HKCU, 'Software\{#Clients}', 'pv', Found)) and (Found <> '') and (Found <> '0.0.0.0'));
end;
