; Built with: iscc /DVersion=1.2.3 installer.iss
#ifndef Version
  #define Version "0.0.0"
#endif

[Setup]
AppId={{6C0B8A52-3B0E-4C5B-9B0D-7E1C2F6E4A91}
AppName=Keyloom
AppVersion={#Version}
AppPublisher=Tocky
AppPublisherURL=https://tocky.io.vn
DefaultDirName={autopf}\Keyloom
DisableProgramGroupPage=yes
; Installs for the current user, so no administrator prompt.
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.19041
SetupIconFile=keyloom.ico
UninstallDisplayIcon={app}\Keyloom.exe
LicenseFile=..\LICENSE
OutputDir=..\out
OutputBaseFilename=Keyloom-{#Version}-windows-setup
; The exe is compressed already.
Compression=lzma2/fast
WizardStyle=modern

[Tasks]
Name: desktopicon; Description: "{cm:CreateDesktopIcon}"; Flags: unchecked

[Files]
Source: "..\release\Keyloom.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\LICENSE"; DestDir: "{app}"
Source: "..\NOTICE"; DestDir: "{app}"

[Icons]
Name: "{autoprograms}\Keyloom"; Filename: "{app}\Keyloom.exe"
Name: "{autodesktop}\Keyloom"; Filename: "{app}\Keyloom.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\Keyloom.exe"; Description: "{cm:LaunchProgram,Keyloom}"; Flags: nowait postinstall skipifsilent
