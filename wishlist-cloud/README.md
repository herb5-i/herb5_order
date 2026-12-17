# 기능 후보 → Cloudflare 저장

herb-order(거래처용 주문앱)와 sengif-erp(사무실용 ERP) 데모의 **＋ 기능 후보** 패널에서 고른 기능 · 메모만 Cloudflare에 모아요.
거래처 데이터는 올리지 않아요. 앱은 후보 JSON만 보내고, 워커도 크기 · 모양 검사로 큰 데이터를 막아요.

```
worker/wrangler.jsonc      워커 설정 (KV id만 넣으면 돼요)
worker/src/index.js        워커 코드
client/wish-cloud.js       앱 쪽 저장 칸 (wishlist.js보다 먼저 불러와요)
```

## 어떻게 움직여요

| 상황 | 저장되는 곳 |
|---|---|
| 공유 키를 넣었고 인터넷 연결됨 | ☁ Cloudflare KV (+ 브라우저에도 같이) |
| 로컬 서버로 엶 | 예전처럼 `wishlist.json`에도 같이 저장 (`/api/wishlist`) |
| 키가 없거나 · 틀리거나 · 연결이 안 됨 | 💾 브라우저(localStorage)에만 — 내보내기 · 불러오기도 그대로 |
| 연결 안 될 때 고친 뒤 다시 연결됨 | 다음에 열 때 · 인터넷이 돌아올 때 클라우드 것과 **합쳐서** 올려요 |
| 두 사람이 동시에 고침 | 서버가 '먼저 저장된 게 있어요'(409)를 돌려주고, 앱이 합쳐서 다시 올려요. 한쪽만 바꾼 칸은 바꾼 쪽, 체크 · 메모 목록은 둘이 더한 것 · 뺀 것을 다 살려요. 같은 칸을 둘 다 다르게 고쳤을 때만 나중 사람이 이겨요 |

- 앱 구분: 주소 `/wish/herb-order`, `/wish/sengif-erp` — KV 안에서도 따로 저장돼요.
- 공유 키: 요청 머리 `X-Wish-Key`. 키가 없으면 읽기 · 쓰기 다 막혀요. 키는 코드 · 공유 HTML에 넣지 않고 **기기마다 한 번** 넣어요.
- 백업: 그날 처음 저장할 때 바뀌기 전 값을 `day:<앱>:<날짜>`로 30일 남겨요. 잘못 지웠으면 `GET /wish/<앱>/days` → `/wish/<앱>/day/2026-12-17`로 꺼내서 불러오기 하면 돼요.
- 무료 요금제 KV 쓰기 하루 1,000번: 고친 뒤 2초 모아서 한 번만 보내고, 바뀐 게 없으면 쓰지 않아요. 다른 사람 변경 확인은 1분마다 '읽기'만 해요.

## 지금 상태 (2026-12-17, Claude가 올림)

- 워커 `wish-store` → https://wish-store.lemontea9605.workers.dev
- KV `wish-store` (id `38bf5117ad6d4493a7f114045ae30570`, `wrangler.jsonc`에 넣어 둠)
- 공유 키 `WISH_KEY`는 Secret으로만 넣었어요 — 키는 대화로만 받았어요(여기 적지 않아요)
- 고친 뒤 다시 올릴 때는 아래 5번 `npx wrangler deploy`만 하면 돼요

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
3. 공유 키 넣기 — 물어보면 아무도 못 맞힐 긴 글자를 넣어요(예: 비밀번호 관리자에서 만든 32자). 이 키는 코드 · 대화에 적지 마세요
   ```bash
   npx wrangler secret put WISH_KEY
   ```
4. 앱을 여는 주소 확인 — `wrangler.jsonc`의 `ALLOWED_ORIGINS`
   - `null` = 파일로 연 공유 HTML, `http://localhost:*` = 로컬 서버(포트 상관없이)
   - 나중에 다른 주소(예: `https://xxx.pages.dev`)로 열면 쉼표로 더해요
5. 올리기 — 끝에 나오는 `https://wish-store.<계정>.workers.dev` 주소를 적어 둬요
   ```bash
   npx wrangler deploy
   ```
6. 살아 있는지 확인 — `{"ok":true,...}`가 나오면 돼요
   ```bash
   curl https://wish-store.<계정>.workers.dev/health
   ```
7. 두 앱에 연결 (아래 'wishlist.js에 붙이기') → 앱을 열고 패널의 🔑 배지를 눌러 키를 넣어요.
   다른 사람에게는 앱 주소 끝에 `#wishkey=키`를 붙여 보내도 돼요(열면 저장하고 주소에서 지워요). 메신저에 키가 남는 게 싫으면 키만 따로 알려 주세요.

키를 바꾸고 싶으면 3번을 다시 하면 돼요(다시 deploy 안 해도 바로 바뀌어요). 그 뒤 각 기기에서 배지를 눌러 새 키를 넣어요.

처음 연결하면 **그 브라우저에 있던 후보(없으면 로컬 서버의 wishlist.json)를 한 번 올려요.** 두 곳에 따로 쌓인 게 있으면, 한 곳에서 먼저 연결한 뒤 다른 곳은 '불러오기'(합치기)로 넣으면 둘 다 살아요.

## wishlist.js에 붙이기

`wish-cloud.js`를 `wishlist.js` 바로 앞에 불러와요(공유 HTML 하나로 만들 때도 이 파일 내용을 그 앞에 그대로 넣어요).

```html
<script src="js/wish-cloud.js"></script>
<script src="js/wish-ideas.js"></script>
<script src="js/wishlist.js"></script>
```

wishlist.js 안에서 바꿀 곳은 세 군데예요:

```js
// 1) 맨 위 — 앱마다 app만 다르게
const WISH = WishCloud.create({
  app: 'herb-order',                                 // ERP는 'sengif-erp'
  url: 'https://wish-store.lemontea9605.workers.dev',
  lsKey: '지금 wishlist.js가 쓰는 localStorage 이름',  // 예전 브라우저 저장분을 그대로 이어받아요
  localApi: '/api/wishlist',                         // 파일로 열면 저절로 건너뛰어요
});

// 2) 불러오기 — 예전 fetch('/api/wishlist') / localStorage 읽기 자리
state = (await WISH.load()) || 빈_상태;
WISH.onRemote(d => { state = d; 패널_다시_그리기(); });  // 다른 사람이 고친 게 들어오면

// 3) 저장하기 — 예전 저장 함수 안을 이 한 줄로
WISH.save(state);

// (패널 머리에 상태 배지) ☁ 클라우드 저장 · 💾 이 브라우저에만 · 🔑 키 넣기
패널머리.appendChild(WISH.badge());

// 내보내기 · 불러오기 버튼은 그대로 두거나 이걸로
WISH.exportFile();                 // wishlist-herb-order.json 내려받기
await WISH.importFile(file);       // 지금 것과 합치기 ('replace'를 두 번째로 주면 바꾸기)
```

## 확인한 것

- 워커: 키 없음 · 틀린 키(401), 없는 앱(400), 너무 긴 메모(400), CORS(`null` · `localhost:아무 포트` 허용, 다른 사이트 막음)
- 두 브라우저가 동시에 체크 · 메모를 고쳐도 둘 다 살아남는지, 연결 끊긴 동안 고친 뒤 다시 열면 합쳐지는지, 브라우저에 있던 예전 후보가 처음 한 번 올라가는지, 바뀐 게 없으면 KV에 안 쓰는지
- `wrangler deploy --dry-run` 통과

실제 Cloudflare에 올린 상태와, 진짜 wishlist.js에 붙인 상태는 아직 확인하지 못했어요.
