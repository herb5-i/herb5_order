# REST API (`/api/v1`)

화면도 같은 API를 써요. 답은 JSON이고, 시간은 1970년부터 센 밀리초(UTC), 경로는 `/`로 나눈 상대 경로예요.

## 들어가는 방법

**① 화면(쿠키)** — `POST /auth/login {login, password, remember}` → `hc_session` 쿠키(HttpOnly · SameSite=Strict).
바꾸는 요청에는 `X-HerbCloud: 1` 머리글이 꼭 있어야 해요.

**② 다른 프로그램(연동 열쇠)** — 환경설정 › 연동에서 만들어요. 한 번만 보여 줘요.

```
Authorization: Bearer hc_…
```

- 읽기만 / 읽기 + 쓰기, 쓸 수 있는 공유 폴더, 끝나는 날을 정할 수 있어요.
- 만든 사람의 권한보다 넓어지지 않아요. **관리 기능은 연동 열쇠로 못 써요.**

> ⚠ **GitHub Pages 같은 공개 사이트의 코드에 연동 열쇠를 넣으면 안 돼요.** 누구나 볼 수 있어요. 직원이 화면에서 직접 넣고 그 기기에만 두거나, 가운데 서버의 비밀 칸에 두세요. 브라우저에서 부를 사이트 주소는 관리자가 '허락할 사이트'에 넣어야 해요(쿠키는 받지 않아요).

## 오류

```json
{ "error": { "code": "conflict", "message": "같은 이름이 이미 있어요.", "data": null } }
```

| 상태 | 뜻 |
|---|---|
| 400 | 잘못된 요청 (이상한 이름 · 경로) |
| 401 | 로그인 필요 |
| 403 | 권한 없음 (`must_change` = 먼저 비밀번호 바꾸기 · `origin` = 허락 안 한 사이트) |
| 404 | 없음 (권한이 없는 공간도 404일 수 있어요) |
| 409 | 부딪힘 (같은 이름 · 그 사이 바뀜 · `in_use` = 다른 프로그램이 쓰는 중 · `no_agent` = 작업 표시줄 프로그램 꺼짐) |
| 421 | 모르는 주소로 들어옴 |
| 429 | 너무 많이 틀림 |
| 503 | `storage_offline` 저장장치 빠짐 · `setup` 처음 설정 전 |
| 507 | 자리 부족 |

## 파일

| 요청 | 설명 |
|---|---|
| `GET /ping` | 로그인 없이. `{app, version, state}` state = none · online · offline |
| `GET /spaces` | 내가 볼 수 있는 공간 `[{id, name, kind, smbShare, w, d}]` |
| `GET /files?space=1&path=폴더` | 목록 `{space, path, w, d, items: [{space, path, name, dir, size, mtime, ext, kind, fav}]}` |
| `GET /files/info?space&path` | 자세히 |
| `POST /files/mkdir` | `{space, path, name}` |
| `POST /files/rename` | `{space, path, name}` |
| `POST /files/move` · `/files/copy` | `{items: [{space, path}], toSpace, toPath, conflict}` · 복사는 `{job}` |
| `POST /files/delete` | `{items}` → 휴지통으로 |
| `GET /files/view?space&path` | 브라우저에서 보기 (이어 받기 Range 지원) |
| `GET /files/download?space&path` | 받기 (Range 지원) |
| `GET /files/thumb?space&path&size` | 작은 사진 |
| `GET·POST /files/text` | 글 파일 읽기 · 쓰기 (`expectMtime`이 다르면 409) |
| `POST /files/zip` → `GET /files/zip/{id}` | 여러 개 묶어 받기 |
| `GET /search?q=&kind=&space=` | 찾기 (초성 · 치는 중간) |
| `GET /recent` · `/media?kind=photo` · `/favorites` · `POST /favorites` · `POST /duplicates` | 모아 보기 |
| `GET /trash` · `POST /trash/restore` · `/trash/purge` | 휴지통 |
| `GET·POST /shares` · `GET·DELETE /shares/{token}` | 공유 링크 (열 때도 로그인 필요) |

`conflict` = `ask`(부딪히면 409) · `overwrite`(옛것은 휴지통) · `rename` · `skip`

### 올리기 (3단계)

```bash
# 1. 시작 → {id, offset, chunk}
curl -X POST $U/uploads -H "Authorization: Bearer $K" -H 'Content-Type: application/json' \
  -d '{"space":2,"dir":"","name":"주문.pdf","size":123456,"conflict":"rename"}'
# 2. chunk 크기씩 차례로 (끊기면 GET /uploads/{id}의 offset부터)
curl -X PUT "$U/uploads/$ID?offset=0" -H "Authorization: Bearer $K" --data-binary @part0
# 3. 끝 → {path, skipped}
curl -X POST $U/uploads/$ID/finish -H "Authorization: Bearer $K" -H 'Content-Type: application/json' -d '{}'
```

## 내 계정

`GET /me` · `POST /me {name}` · `POST /me/password {current, next}` · `GET /sessions` · `DELETE /sessions/{id}` · `GET /people` · `GET /home` · `GET /activity` · `GET /jobs` · `GET /jobs/{id}` · `POST /jobs/{id}/cancel`

## 관리자 (화면 로그인만)

| 묶음 | 주소 |
|---|---|
| 사용자 | `GET·POST /users` · `PATCH /users/{id}` · `POST /users/{id}/password` · `/kick` |
| 공유 폴더 | `GET·POST /admin/spaces` · `PATCH /admin/spaces/{id}` |
| 설정 · 연동 | `GET·POST /admin/settings` · `/admin/tokens` |
| 저장장치 | `/admin/storage` · `/storage/inspect` · `/storage/change` · `/storage/acl` · `/reindex` |
| 백업 | `/admin/backup` · `/backup/plans` · `/backup/plans/{id}/run` · `/backup/snapshots` · `/backup/verify` · `/backup/restore-files` · `/backup/restore-db` |
| 이전 | `/admin/migration/export` |
| 컴퓨터 | `/admin/network` · `/autostart` · `/nosleep` · `/restart` · `/ops` (승인 기다리는 일) |
| SMB | `/admin/smb` · `/smb/share` · `/smb/user` · `/smb/relink` |
| 외부 접속 | `/admin/remote` · `/remote/{id}/{enable·disable·keepalive}` · `/remote-switch/{id}` · `/remote-commit` · `/remote-rollback` |
| 그 밖 | `/admin/log` · `/admin/test` · `/admin/update-check` · `/notices` |

사용자 · 공유 폴더 · 저장장치 · 백업 · 이전 · 알림 · 남의 활동 · 세부 설정 · 연동 열쇠 · 기기 로그아웃 · 네트워크 바꾸기는 **서버관리자**만, 위험한 일은 비밀번호를 한 번 더 물어요.
`/setup/*`(처음 설정)은 서버 컴퓨터 앞에서만, `/agent/*` · `/helper/*`는 그 컴퓨터의 열쇠 파일이 있어야만 돼요.

## Herb5 주문관리와 잇기 (나중에)

지금은 **아무것도 연결하지 않았어요.** Cloudflare KV는 그대로 따로예요. 이을 때 권하는 방법:
주문관리용 공유 폴더 하나 → 그 폴더에만 되는 연동 열쇠 → 직원 기기에서 외부 접속 주소로 부르기.
