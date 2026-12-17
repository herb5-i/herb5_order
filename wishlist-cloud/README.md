# 기능 후보 → Cloudflare 저장

herb-order(거래처용 주문앱)와 sengif-erp(사무실용 ERP) 데모의 **＋ 기능 후보** 패널에서 고른 기능 · 메모만 Cloudflare에 모아요.
거래처 데이터는 올리지 않아요. 패널이 저장하는 후보 JSON만 보내고, 워커도 크기 · 모양 검사로 큰 데이터를 막아요.

```
client/wishlist.js         바뀐 기능 후보 패널 — 두 앱의 js/wishlist.js를 이걸로 바꾸면 끝 (두 앱 같은 파일)
worker/wrangler.jsonc      워커 설정
worker/src/index.js        워커 코드
```

공유 HTML(나란히 보기)을 다시 만들 때도 이 wishlist.js가 들어가면 돼요. 저장 주소는 파일 안에 들어 있어요
(`https://wish-store.lemontea9605.workers.dev`, 바꾸려면 wishlist.js보다 먼저 `window.WISH_CLOUD = '주소'`).

## 어떻게 움직여요

| 상황 | 저장되는 곳 |
|---|---|
| 인터넷 연결됨 | ☁ Cloudflare KV (+ 브라우저에도 같이) |
| 로컬 서버로 엶 | 예전처럼 `wishlist.json`에도 같이 저장 (`/api/wishlist`) |
| 연결이 안 됨 | 💾 브라우저(localStorage)에만 — 내보내기 · 불러오기도 그대로 |
| 연결 안 될 때 고친 뒤 다시 연결됨 | 다음에 열 때 · 인터넷이 돌아올 때 클라우드 것과 **합쳐서** 올려요 |
| 두 사람이 동시에 고침 | 서버가 '먼저 저장된 게 있어요'(409)를 돌려주고, 앱이 합쳐서 다시 올려요. 한쪽만 바꾼 칸은 바꾼 쪽, 체크 · 메모 목록은 둘이 더한 것 · 뺀 것을 다 살려요. 같은 칸을 둘 다 다르게 고쳤을 때만 나중 사람이 이겨요 |

- 앱 구분: 주소 `/wish/herb-order`, `/wish/sengif-erp` — KV 안에서도 따로 저장돼요.
- 공유 키 없음: 저장(PUT)은 `ALLOWED_ORIGINS`에서 연 앱만(다른 사이트 · 주소 없는 요청은 403), 한 IP 1분에 30번까지. 읽기는 주소를 알면 누구나 — 그래서 기능 후보만 저장해요.
- 백업: 그날 처음 저장할 때 바뀌기 전 값을 `day:<앱>:<날짜>`로 30일 남겨요. 잘못 지웠으면 `GET /wish/<앱>/days` → `/wish/<앱>/day/2026-12-17`로 꺼내서 불러오기 하면 돼요.
- 무료 요금제 KV 쓰기 하루 1,000번: 고친 뒤 2초 모아서 한 번만 보내고, 바뀐 게 없으면 쓰지 않아요. 다른 사람 변경 확인은 1분마다 '읽기'만 해요.

## 지금 상태 (2026-12-17, Claude가 올림)

- 워커 `wish-store` → https://wish-store.lemontea9605.workers.dev
- KV `wish-store` (id `38bf5117ad6d4493a7f114045ae30570`, `wrangler.jsonc`에 넣어 둠)
- **공유 키 없음**(2026-12-17 사용자 요청 · 허브아이 ERP 메모처럼): 저장은 허용한 곳(파일로 연 HTML · localhost)에서 연 앱만, 한 IP가 1분에 30번까지
- 고친 뒤 다시 올릴 때는 아래 5번 `npx wrangler deploy`만 하면 돼요

## 앱 화면 인터넷 주소 (2026-12-17 사용자 요청)

- 주소는 `https://wish-store.lemontea9605.workers.dev/v/<비밀 글자>/` 꼴이에요. 비밀 글자는 Secret `SITE_TOKEN`에만 있고 여기엔 안 적어요(사용자에게 대화로만).
  - `/v/<비밀>/` = 두 앱 나란히 보기 · `/v/<비밀>/order` = 주문앱만 · `/v/<비밀>/erp` = ERP만
  - 비밀 글자가 틀리면 404. 검색에 안 나오게 noindex. 휴대폰(≤820px)은 위아래로 나란히.
- 실제 거래처 데이터(휴대폰 번호 · 주소 포함)가 그대로 들어 있어요(사용자가 '그대로 올리기'를 골랐어요). 주소를 받은 사람은 다 볼 수 있어요.
- 페이지 HTML은 KV `page:side|order|erp`에 있어요(저장소엔 안 올려요). 앱을 고쳤으면:
  ```bash
  curl -X PUT --data-binary @나란히보기.html https://wish-store.lemontea9605.workers.dev/v/<비밀>/_up/side
  ```
  (`order` · `erp`도 같은 방법, 각 앱 HTML 하나짜리 파일)
- 나란히 보기는 앱을 srcdoc로 열어요. srcdoc 안 링크(#/order)는 바깥 페이지 주소로 열려서 나란히 보기가 안에 또 열렸어요(2026-12-17 '주문 탭을 누르면 ERP가 떠요') → `load()`가 앱 `<head>`에 HASHFIX 스크립트를 넣어 `#` 링크는 앱 안에서 주소 뒤만 바꿔요. blob 주소로 여는 건 파일로 열 때 저장소(localStorage)가 막혀서 안 돼요.
- 주소를 바꾸고 싶으면 Secret `SITE_TOKEN`을 새 글자로 바꾸면 예전 주소는 바로 막혀요.

## 배포 순서 (처음부터 직접 할 때)

PC에 Node.js가 있으면 돼요. `worker` 폴더에서:

1. Cloudflare 로그인
   ```bash
   npx wrangler login
   ```
2. 저장 칸(KV) 만들기 — 나온 `id`를 `wrangler.jsonc`의 `여기에_KV_ID` 자리에 넣어요
   ```bash
   npx wrangler kv namespace create WISH
   ```
3. 앱을 여는 주소 확인 — `wrangler.jsonc`의 `ALLOWED_ORIGINS`
   - `null` = 파일로 연 공유 HTML, `http://localhost:*` = 로컬 서버(포트 상관없이)
   - 나중에 다른 주소(예: `https://xxx.pages.dev`)로 열면 쉼표로 더해요
4. 올리기 — 끝에 나오는 `https://wish-store.<계정>.workers.dev` 주소를 적어 둬요
   ```bash
   npx wrangler deploy
   ```
5. 살아 있는지 확인 — `{"ok":true,...}`가 나오면 돼요
   ```bash
   curl https://wish-store.<계정>.workers.dev/health
   ```
6. 두 앱의 `js/wishlist.js`를 `client/wishlist.js`로 바꿔요. 끝이에요(키 넣기 없음).

새 wishlist.js로 처음 열면 **그 브라우저에 있던 후보(없으면 로컬 서버의 wishlist.json)를 클라우드 것과 합쳐서 올려요.** 여러 브라우저에 따로 쌓인 것도 각각 열 때 합쳐져요.

## 패널에서 달라진 것

- 아래 줄에 **☁ / ⚠ 버튼**이 생겼어요. ☁ = 클라우드에 모이는 중, ⚠ = 클라우드에 안 닿아서 이 브라우저에만 저장 중. 누르면 클라우드에서 다시 받고 못 올린 것을 올려요.
- 저장하면 '☁ 클라우드에 저장했어요' / '다른 곳에서 고친 것과 합쳐서 저장했어요' / '이 브라우저에 저장했어요…'가 떠요.
- 패널을 열 때 · 창으로 돌아올 때 · 인터넷이 다시 될 때 클라우드에서 새로 받아요. 패널에서 고치는 중이었으면 고친 것과 합쳐요.
- 처음 키를 넣은 브라우저에 예전에 고른 것이 있으면 클라우드 것과 합쳐서 올려요(지워지지 않아요).
- 내보내기 · 불러오기는 그대로예요.
- 알아 둘 것: Cloudflare 저장은 바뀐 내용이 다른 지역에 퍼지는 데 길게는 1분쯤 걸려요. 두 사람이 1분 안에 거의 동시에 저장하면 드물게 한쪽 것이 빠질 수 있어요(이럴 땐 다시 체크하고 저장하면 돼요). 날마다 백업도 남아요.

## 확인한 것

- 가짜 저장 서버 + 브라우저 두 개로 14가지(공유 키 없앤 뒤): 다른 사이트 · 주소 없는 저장 막기 · 키 없이 읽기 · 예전에 이 브라우저에만 있던 것 올리기 · 다른 브라우저에서 보이기 · 동시에 고친 것 합치기 · 연결 끊겼을 때 ⚠ · ☁/⚠ 눌러 다시 올리기
- 진짜 Cloudflare에서: 공유 HTML(파일로 엶) 안의 주문앱 · ERP가 각각 따로 저장되는 것 → 확인 후 시험 데이터는 지웠어요
- 휴대폰 폭 320 · 360 · 390에서 아래 줄이 넘치지 않는지
