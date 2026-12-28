# 구조

```
 휴대폰 · PC 브라우저 ─(가게 안 http / 외부 https)─┐
                                                   ▼
  외부 접속 모듈 ── 127.0.0.1:8420 ──► HerbCloud.Server (Windows 서비스)
  (Tailscale, 나중의 HerbLink)            │ 문지기 → API → 파일 · DB
        ▲                                 │ 관리자 일은 '부탁'만 적어 둠
        │ 켜기 · 끄기 · 상태               ▼
  HerbCloud.exe (작업 표시줄) ──UAC 승인──► HerbCloud.Helper.exe (그때만 관리자 권한)
                                            서비스 · 방화벽 · SMB 공유/계정 · 폴더 권한 · 절전
 파일 탐색기 ── Windows SMB ──► 고른 공유 폴더만 (권한은 NTFS ACL)
```

| 프로젝트 | 하는 일 | 권한 |
|---|---|---|
| `HerbCloud.Server` | 웹 화면 · API · 파일 · DB · 백업 · 이전 | `NT SERVICE\HerbCloud` (저장소 폴더에만 권한이 있는 전용 계정) |
| `HerbCloud` (Tray) | 작업 표시줄 아이콘, 연결 모듈 실행, 승인 창 띄우기 | 로그인한 사용자 |
| `HerbCloud.Helper` | 관리자 일을 하나씩 확인받고 실행. 설치 · 업데이트 · 삭제도 맡아요 | UAC로 올린 관리자 |
| `HerbCloud.Remote` | 외부 접속 모듈의 약속(인터페이스)과 불러오기 | — |
| `HerbCloud.Connector.Tailscale` | Tailscale 켜고 끄기 · 상태 | 작업 표시줄 프로그램 안 |
| `HerbCloud.Shared` | 경로 · 설정 파일 · Windows 함수 | — |
| `src/web` | React + TypeScript 화면 → `wwwroot` | — |

**왜 셋으로 나눴나요?** 인터넷을 상대하는 서버가 뚫려도 Windows 전체를 바꿀 수 없게 하려는 거예요. 서버는 부탁만 하고, 실행은 사람이 승인한 도우미가 해요.

## 폴더

```
C:\Program Files\HerbCloud\        프로그램 (업데이트하면 바뀌어요)
  connectors\tailscale\            연결 모듈 (따로 바꿀 수 있어요)
C:\ProgramData\HerbCloud\          이 컴퓨터만의 설정
  server.json                      포트 · 가게 안 접속 · 저장소 위치와 표식
  agent.key · helper.key           서버 ↔ 작업 표시줄 · 도우미 열쇠 (컴퓨터마다 새로 만듦)
  update-backup\                   업데이트 전 복사본
D:\HerbCloud_Data\                 저장소 (이 폴더만 옮기면 다 옮겨져요)
  Files · Shared · Private         사용자 파일 (보통 파일 그대로)
  Trash · Thumbnails · Database · Config · Logs · Backup   내부용 — 공유하지 않아요
```

DB에는 모두 **공간 번호 + 상대 경로**로 적어요. 그래서 D:가 E:로 바뀌어도 그대로예요.
시작할 때, 그리고 파일을 다룰 때마다 `Config\storage.json`의 표식을 확인하고, 안 맞으면 멈추고 다른 드라이브에서 같은 표식을 찾아요.

## 기술 선택

| 요청 | 쓴 것 | 이유 |
|---|---|---|
| ASP.NET Core LTS | .NET 10 (LTS) | 요청대로. 실행 환경을 설치 파일에 같이 넣어요 |
| React + TypeScript | React 19 · Vite | 요청대로. 바깥 주소에서 받는 파일 없이 다 넣었어요 |
| SQLite | SQLite (WAL) | 요청대로. 큰 파일은 넣지 않아요 |
| 설치 프로그램 | Inno Setup 6 | 한국어 화면 · 이전 판 덮어 설치가 쉬워요 |
| 설치 마법사 | 설치창 + 웹 마법사 | 저장장치 · 계정 · 접속 확인은 서버가 실제로 켜져야 확인할 수 있어서, 설치창은 프로그램만 넣고 나머지 단계는 바로 열리는 웹 화면에서 해요 |
| SMB | Windows 기본 SMB 서버 | 따로 만든 SMB는 위험해서, 공유 · 계정 · 권한만 맞춰요 |
| 외부 접속 | Tailscale Serve | 포트를 열지 않고 HTTPS를 줘요 |

## 흐름 몇 가지

- **올리기**: 시작(자리 · 권한 · 용량 확인) → 8MB씩 내부 임시 파일(`up-….part`)에 → 끝(크기 확인 · 이름 충돌 · 옛 파일은 휴지통 · 한 번에 이름 바꾸기). 중간에 끊기면 받은 데부터 이어요.
- **찾기 목록**: 파일이 원본이고 DB의 목록은 언제든 다시 만들 수 있어요. 파일 탐색기에서 바꾼 것은 감시 + 주기적 훑기로 따라가요.
- **백업**: `HerbCloud_Backup/{repo.json, objects/해시, snapshots/}`. 같은 내용은 한 번만 담아요. 이전 꾸러미도 같은 모양이에요.
- **업데이트**: 서비스 멈춤 → 설정 · DB · 프로그램 복사 → 바꾸기 → 켜서 45초 안에 확인 → 안 되면 셋 다 되돌리기.

## 외부 접속 모듈

[HERBLINK_CONNECTOR.md](HERBLINK_CONNECTOR.md)에 약속과 만드는 법이 있어요.
