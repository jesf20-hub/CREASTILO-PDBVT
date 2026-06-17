; ERP Abarrotes - Inno Setup Script
; Genera un instalador profesional para Windows

#define MyAppName "ERP Abarrotes"
#define MyAppVersion "1.0.0"
#define MyAppPublisher "ERP Abarrotes"
#define MyAppURL "http://localhost:3000"
#define MyAppExeName "ERP Abarrotes.exe"

[Setup]
AppId={{B8F4A3E2-1D5C-4F7A-9B3E-6C2D8A1E5F0B}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={autopf}\{#MyAppName}
DefaultGroupName={#MyAppName}
AllowNoIcons=yes
OutputDir=.\output
OutputBaseFilename=ERP_Abarrotes_Setup_v{#MyAppVersion}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=admin
AlwaysRestart=no
DisableProgramGroupPage=yes
UninstallDisplayIcon={app}\{#MyAppExeName}
SetupIconFile=..\frontend\electron\icon.ico

[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"

[Messages]
Spanish.WelcomeLabel2=Este asistente instalará [name/ver] en tu computadora.%n%nEl sistema incluye:%n- Aplicación de escritorio ERP%n- Servidor API backend%n- Base de datos PostgreSQL

[Dirs]
Name: "{app}\backend\backups"
Name: "{app}\backend\uploads"
Name: "{app}\data"

[Files]
Source: "..\frontend\release\ERP Abarrotes-{emit SetupSetting("AppVersion")}.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\backend\dist\src\*"; DestDir: "{app}\backend\dist\src"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\backend\node_modules\*"; DestDir: "{app}\backend\node_modules"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\backend\package.json"; DestDir: "{app}\backend"; Flags: ignoreversion
Source: "..\backend\prisma\*"; DestDir: "{app}\backend\prisma"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\backend\.env"; DestDir: "{app}\backend"; Flags: ignoreversion
Source: "..\scripts\*"; DestDir: "{app}\scripts"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "postgresql-installer.exe"; DestDir: "{tmp}"; Flags: deleteafterinstall; Check: not IsPostgreSQLInstalled
Source: "..\frontend\electron\icon.ico"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"; Tasks: desktopicon
Name: "{autoprograms}\Backend {#MyAppName}"; Filename: "{app}\backend\service.js"; Parameters: "--install"; WorkingDir: "{app}\backend"
Name: "{autoprograms}\Desinstalar {#MyAppName}"; Filename: "{uninstallexe}"

[Tasks]
Name: "desktopicon"; Description: "Crear acceso directo en el escritorio"; GroupDescription: "Accesos directos:"
Name: "installservice"; Description: "Instalar backend como servicio de Windows (inicia automáticamente)"; GroupDescription: "Configuración:"
Name: "initdb"; Description: "Inicializar base de datos (ejecutar migraciones)"; GroupDescription: "Configuración:"

[Run]
Filename: "{app}\backend\service.js"; Parameters: "--install"; WorkingDir: "{app}\backend"; StatusMsg: "Instalando servicio backend..."; Flags: runhidden; Tasks: installservice
Filename: "{cmd}"; Parameters: "/C cd /d ""{app}\backend"" && npx prisma db push"; WorkingDir: "{app}\backend"; StatusMsg: "Inicializando base de datos..."; Flags: runhidden; Tasks: initdb
Filename: "{app}\{#MyAppExeName}"; Description: "Iniciar {#MyAppName}"; Flags: postinstall nowait skipifsilent shellexec

[UninstallRun]
Filename: "{app}\backend\service.js"; Parameters: "--uninstall"; WorkingDir: "{app}\backend"; Flags: runhidden

[Code]
function IsPostgreSQLInstalled: Boolean;
var
  ResultCode: Integer;
begin
  Result := Exec('pg_config', '--version', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  if ResultCode <> 0 then
    Result := False;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  EnvFile: String;
  EnvContent: String;
begin
  if CurStep = ssPostInstall then
  begin
    EnvFile := ExpandConstant('{app}\backend\.env');
    if not FileExists(EnvFile) then
    begin
      EnvContent :=
        'DATABASE_URL=postgresql://erp_user:erp_password@localhost:5432/erp_abarrotes' + #13#10 +
        'JWT_SECRET=erp-prod-secret-' + IntToStr(Random($7FFFFFFF)) + #13#10 +
        'JWT_EXPIRES_IN=8h' + #13#10 +
        'PORT=3000' + #13#10 +
        'CORS_ORIGINS=http://localhost:5173';
      SaveStringToFile(EnvFile, EnvContent, False);
    end;
  end;
end;
