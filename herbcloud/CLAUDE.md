# HerbCloud 작업 안내

가게 PC용 자체 NAS예요. **이 폴더(`herbcloud/`)와 `.github/workflows/herbcloud-windows.yml`만 고쳐요.**
위쪽 Herb5 주문관리 사이트 · ERP · Cloudflare · Firebase · GitHub Pages 설정은 건드리지 않아요. HerbCloud 작업을 `main`에 올리는 건 사용자가 말할 때만 해요.

사용자는 개발자가 아닌 가게 운영자예요. 화면 · 설명은 쉬운 한국어(해요체)로, 모르는 것은 모른다고 말하고 물어봐요.

## 절대 지킬 것

- 포맷 · 파티션 변경 · 사용자 파일 자동 삭제/이동 코드를 넣지 않아요. 지우기는 늘 휴지통이 먼저예요.
- 경로는 꼭 `SafePath`를 거쳐요. 직접 `Path.Combine(root, 사용자 글)` 하지 않아요.
- 저장장치가 빠졌을 때(`Storage.State != online`) 아무 곳에도 쓰지 않아요. 저장소 표식(`Config/storage.json`의 id)이 맞을 때만 써요.
- 관리자 권한 일은 서버가 직접 하지 않아요. `Ops.Request` → 작업 표시줄 → UAC → `HerbCloud.Helper`. 도우미는 부탁을 **다시 검사**(`Sys.Validate`)해요. 새 종류를 더하면 `StepText.Describe`(사람이 읽는 설명)와 `Validate`에도 넣어요.
- `HerbCloud.Server`에 Tailscale 낱말을 넣지 않아요. 연결 모듈(`HerbCloud.Connector.*`)과 `connector.json`만 알아요.
- 사용자 파일을 브라우저에서 웹페이지로 실행하게 내보내지 않아요(HTML · SVG는 받기만).
- 비밀번호 · 열쇠 · 사용자 파일은 저장소 · 기록 · 대화에 남기지 않아요.
- 시험은 임시 폴더나 GitHub의 버리는 Windows에서만 해요. 가게 HDD로 시험하지 않아요.

## 명령

```bash
build/web.sh                      # 화면 만들기 (타입 검사 + vite)
build/publish.sh                  # Windows용 묶음 → out/app (리눅스에서도 돼요)
dotnet test tests/HerbCloud.Tests --filter FullyQualifiedName~FileTests   # SecurityTests · SafetyTests 도 (따로 같이 돌리면 빨라요)
node tests/ui/audit.mjs 320,390,768,1280 [dark]   # 화면 넘침 · 겹침 · 잘림. 총 0건이어야 해요
node tests/ui/flow.mjs up|use|perm|mob            # 진짜 서버 + 브라우저로 눌러 보기
node tests/ui/move.mjs ; node tests/ui/wizard.mjs
```

설치 파일은 Windows에서 `ISCC /DAppVer=버전 installer\HerbCloud.iss`. 브랜치에 올리면 GitHub Actions가 만들고 **진짜 Windows에서 설치부터 삭제까지**(`tests/windows/e2e.ps1`) 시험해요.

## 고칠 때

- 화면을 바꾸면 `audit.mjs`를 휴대폰 · 태블릿 · PC 폭과 다크로 돌리고 캡처를 눈으로 봐요.
- 서버를 바꾸면 세 시험 묶음, 설치 · 도우미 · 공유 · 저장장치를 바꾸면 Actions가 초록인지까지 봐요.
- DB 모양을 바꾸면 `Db.cs`의 `Schema.Steps` 맨 뒤에 한 칸을 더해요. 예전 칸은 고치지 않아요.
- 버전은 `Directory.Build.props` 한 곳. `docs/CHANGELOG.md` · `PROGRESS.md` · `TEST_REPORT.md`도 같이 고쳐요.
- 시험 못 한 것을 '됨'이라고 적지 않아요.
