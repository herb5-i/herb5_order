; HerbCloud 설치 프로그램 (Inno Setup 6.4+)
;   ISCC /DAppDir=..\out\app /DAppVer=1.0.0 HerbCloud.iss
; 파일을 두는 저장장치는 여기서 건드리지 않아요. 저장 폴더는 설치 뒤 처음 설정 화면에서 골라요.
#ifndef AppVer
  #define AppVer "1.0.0"
#endif
#ifndef AppDir
  #define AppDir "..\out\app"
#endif

[Setup]
AppId={{7C1B5B1E-6A0B-4E0C-9C55-4E45524243AA}
AppName=HerbCloud
AppVersion={#AppVer}
AppVerName=HerbCloud {#AppVer}
AppPublisher=Herb5
VersionInfoVersion={#AppVer}
DefaultDirName={autopf}\HerbCloud
DefaultGroupName=HerbCloud
DisableProgramGroupPage=yes
DisableDirPage=auto
DisableWelcomePage=no
AlwaysShowDirOnReadyPage=yes
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
OutputDir=Output
OutputBaseFilename=HerbCloud_Setup
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
SetupIconFile=..\assets\herbcloud.ico
UninstallDisplayIcon={app}\HerbCloud.exe
UninstallDisplayName=HerbCloud
CloseApplications=no
RestartApplications=no
SetupLogging=yes
InfoBeforeFile=guide.txt

[Languages]
Name: "ko"; MessagesFile: "compiler:Languages\Korean.isl"

[Messages]
ko.WelcomeLabel1=HerbCloud를 설치할게요
ko.WelcomeLabel2=이 컴퓨터를 우리 가게 파일 저장소로 만들어요.%n%n설치하는 동안 하드디스크를 포맷하거나 원래 있던 파일을 지우지 않아요.
ko.FinishedHeadingLabel=설치가 끝났어요
ko.FinishedLabel=이어서 인터넷 창이 열리면 파일을 둘 저장장치를 고르고 관리자 계정을 만들어 주세요.
ko.FinishedLabelNoIcons=이어서 인터넷 창이 열리면 파일을 둘 저장장치를 고르고 관리자 계정을 만들어 주세요.

[Tasks]
Name: "desktopicon"; Description: "바탕 화면에 바로 가기 만들기"

[InstallDelete]
; 예전 화면 파일만 치워요 (프로그램 폴더 안). 사용자가 더한 연결 모듈(connectors)은 그대로 둬요.
Type: filesandordirs; Name: "{app}\wwwroot"

[Files]
Source: "{#AppDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\HerbCloud"; Filename: "{app}\HerbCloud.exe"; Parameters: "--open"
Name: "{group}\HerbCloud 지우기"; Filename: "{uninstallexe}"
Name: "{autodesktop}\HerbCloud"; Filename: "{app}\HerbCloud.exe"; Parameters: "--open"; Tasks: desktopicon

[Registry]
Root: HKLM; Subkey: "SOFTWARE\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "HerbCloud"; ValueData: """{app}\HerbCloud.exe"" --tray"; Flags: uninsdeletevalue

[Run]
Filename: "{app}\HerbCloud.exe"; Parameters: "--open"; Description: "HerbCloud 열기"; Flags: postinstall nowait runasoriginaluser skipifsilent

[Code]
var Failed: Boolean;

function Helper(Args: String; var Code: Integer): Boolean;
begin
  Log('도우미: ' + Args);
  Result := Exec(ExpandConstant('{app}\HerbCloud.Helper.exe'), Args + ' --quiet', '', SW_HIDE, ewWaitUntilTerminated, Code);
  Log(Format('결과 %d', [Code]));
end;

function Busy(Dir: String): Boolean; // 다른 파일이 들어 있는 폴더인지
var F: TFindRec;
begin
  Result := False;
  if DirExists(Dir) and not FileExists(Dir + '\HerbCloud.Server.exe') and FindFirst(Dir + '\*', F) then
    try repeat if (F.Name <> '.') and (F.Name <> '..') then Result := True; until Result or not FindNext(F); finally FindClose(F); end;
end;

function NextButtonClick(CurPageID: Integer): Boolean;
begin
  Result := True;
  if (CurPageID = wpSelectDir) and Busy(WizardDirValue) then begin
    SuppressibleMsgBox('이 폴더에는 다른 파일이 들어 있어요. 섞이지 않게 비어 있는 폴더나 새 폴더를 골라 주세요.' + #13#10 + '(파일을 저장할 곳은 설치 뒤에 따로 골라요)', mbError, MB_OK, IDOK);
    Result := False;
  end;
end;

procedure CloseTray;
var W: HWND; I: Integer;
begin
  W := FindWindowByClassName('HerbCloudTray');
  if W <> 0 then begin
    PostMessage(W, 16, 0, 0);
    for I := 1 to 20 do begin Sleep(150); if FindWindowByClassName('HerbCloudTray') = 0 then break; end;
  end;
end;

function UpdateReadyMemo(Space, NewLine, MemoUserInfoInfo, MemoDirInfo, MemoTypeInfo, MemoComponentsInfo, MemoGroupInfo, MemoTasksInfo: String): String;
begin
  Result := MemoDirInfo + NewLine + NewLine + '관리자 권한으로 하는 일:' + NewLine
    + Space + '• 프로그램 파일을 위 폴더에 넣기' + NewLine
    + Space + '• 컴퓨터를 켜면 저절로 켜지는 Windows 서비스 HerbCloud 등록' + NewLine
    + Space + '• 설정 폴더 만들기: ' + ExpandConstant('{commonappdata}\HerbCloud') + NewLine
    + Space + '• 로그인하면 작업 표시줄 아이콘 켜기' + NewLine + NewLine
    + '하지 않는 일:' + NewLine
    + Space + '• 포맷 · 파티션 바꾸기 · 원래 있던 파일 지우기' + NewLine
    + Space + '• 방화벽 · Windows Defender 끄기, 포트 열기' + NewLine
    + Space + '• 원래 있던 공유 폴더 바꾸기';
  if FileExists(ExpandConstant('{app}\HerbCloud.Server.exe')) then
    Result := Result + NewLine + NewLine + '이미 설치돼 있어서 업데이트로 진행해요. 설정과 목록을 먼저 백업하고, 새 버전이 안 켜지면 예전 버전으로 되돌려요.';
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var Code: Integer;
begin
  Result := '';
  CloseTray;
  if FileExists(ExpandConstant('{app}\HerbCloud.Helper.exe')) then
    if (not Helper('pre-update', Code)) or (Code <> 0) then
      Result := '업데이트 전에 백업을 만들지 못해서 멈췄어요. 저장장치가 연결돼 있는지, C: 드라이브에 빈 공간이 있는지 확인하고 다시 해 주세요.' + #13#10 + '자세한 내용: ' + ExpandConstant('{commonappdata}\HerbCloud\logs\helper.log');
end;

procedure CurStepChanged(CurStep: TSetupStep);
var Code: Integer;
begin
  if CurStep = ssPostInstall then begin
    WizardForm.StatusLabel.Caption := '서버를 켜고 확인하는 중이에요';
    if (not Helper('install', Code)) or (Code <> 0) then begin
      Failed := True;
      SuppressibleMsgBox('서비스를 등록하지 못했어요.' + #13#10 + '자세한 내용: ' + ExpandConstant('{commonappdata}\HerbCloud\logs\helper.log'), mbError, MB_OK, IDOK);
    end else if (not Helper('post-install', Code)) or (Code <> 0) then begin
      Failed := True;
      SuppressibleMsgBox('새 버전이 제대로 켜지지 않았어요. 예전 버전이 있었다면 그것으로 되돌렸어요. 파일은 그대로예요.' + #13#10 + '자세한 내용: ' + ExpandConstant('{commonappdata}\HerbCloud\logs\helper.log'), mbError, MB_OK, IDOK);
    end;
  end;
end;

function GetCustomSetupExitCode: Integer;
begin
  if Failed then Result := 10 else Result := 0;
end;

function InitializeUninstall: Boolean;
begin
  Result := UninstallSilent or (MsgBox('HerbCloud 프로그램을 지울까요?' + #13#10#13#10 + '저장해 둔 파일(HerbCloud_Data 폴더)과 백업은 지우지 않아요. 그 폴더는 파일 탐색기에서 그대로 열 수 있어요.', mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES);
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var Code: Integer; Dir: String;
begin
  if CurUninstallStep = usUninstall then begin
    CloseTray;
    if (not Helper('uninstall', Code)) or (Code <> 0) then
      if not UninstallSilent then MsgBox('서비스를 다 정리하지 못했어요. 컴퓨터를 다시 켠 뒤 한 번 더 지워 주세요.', mbError, MB_OK);
  end;
  if (CurUninstallStep = usPostUninstall) and not UninstallSilent then begin
    Dir := ExpandConstant('{commonappdata}\HerbCloud');
    if DirExists(Dir) and (MsgBox('설정(저장 폴더 위치 · 연결 열쇠 · 오류 기록)도 지울까요?' + #13#10#13#10 + '남겨 두면 다시 설치했을 때 이어서 쓸 수 있어요. 저장해 둔 파일은 어느 쪽이든 그대로예요.', mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES) then
      DelTree(Dir, True, True, True);
  end;
end;

[UninstallDelete]
Type: filesandordirs; Name: "{app}\wwwroot"
Type: filesandordirs; Name: "{app}\connectors"
Type: files; Name: "{app}\*.hc-old"
Type: dirifempty; Name: "{app}"
