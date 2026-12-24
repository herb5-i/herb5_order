// Herb5 · 허브아이 — 카페24 중계 서버 (Cloudflare Worker)
// 하는 일: 카페24 Client Secret을 숨겨 두고, 토큰을 대신 갱신하고, 사이트가 요청하면 주문을 가져오고 송장번호를 등록해 줘요.
// 사이트에 로그인한 사람(Firebase 계정 목록에 있는 사람)만 쓸 수 있어요.
//
// Cloudflare 설정 (대시보드 → 이 Worker → Settings)
//   Variables:  CAFE24_MALL_ID, CAFE24_CLIENT_ID, REDIRECT_URI, FIREBASE_PROJECT, ALLOWED_ORIGIN
//   Secret:     CAFE24_CLIENT_SECRET, DATA_GO_KR_KEY (공공데이터포털 인증키 · 경매 가격)
//               ANTHROPIC_API_KEY (AI 상담사 · Claude 사용 키, Anthropic 콘솔에서 충전)
//               NAVER_LOGIN_ID, NAVER_LOGIN_SECRET (네이버 개발자센터 '네이버 로그인' 앱), FIREBASE_SA (Firebase 서비스 계정 키 JSON 통째로 · 네이버 로그인 출입증 만들기 · 상태창 알림(푸시) 보내기)
//   KV binding: TOKENS
//   Cron:       0 18 * * *   (매일 새벽 3시(한국)에 토큰을 미리 갱신해서 2주 만료를 막고, 보낼 날이 된 날짜 지정 주문의 배송보류를 풀어요)
//               30 * * * *   (매시간 30분: 토큰이 1시간 안에 끝나면 미리 갱신 — 여러 요청이 한꺼번에 갱신하다 실패하는 걸 막아요, 2026-12-08)

const API_VERSION = '2026-09-01';

export default {
  async fetch(req, env) {
    const cors = corsHeaders(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    try {
      const url = new URL(req.url);
      if (req.method === 'GET' && /^\/img\/[a-z0-9]{6,24}\.png$/.test(url.pathname)) return imgGet(env, url.pathname.slice(5, -4));   // 공지 이미지는 누구나 볼 수 있어요
      if (req.method === 'GET' && url.pathname === '/fb/read') return fbRead(env, url.searchParams.get('k'));   // 개선 메모: 읽기 전용 주소(키가 맞을 때만) — Claude가 읽어요
      if (req.method === 'GET' && url.pathname.startsWith('/auc/')) {   // 경매 가격(공공데이터): 로그인한 사람, 또는 개선 메모 읽기 키가 맞을 때(Claude가 확인용으로) — 읽기만 해요
        const k = url.searchParams.get('k'), fk = k ? await env.TOKENS.get('fbkey') : null; if (!(k && fk && k === fk)) await checkUser(req, env);
        return json(await aucRoute(env, url), cors); }
      if (req.method === 'GET' && url.pathname === '/crm/stats') {   // 고객 등급 분석용 (읽기만): 이름 · 전화 · 주소 없이 손님 번호(해시) · 날짜 · 금액 · 품목 · 시도만 — 로그인한 관리자, 또는 개선 메모 읽기 키(Claude 확인용)
        const k = url.searchParams.get('k'), fk = k ? await env.TOKENS.get('fbkey') : null; if (!(k && fk && k === fk)) needAdmin(await checkUser(req, env));
        const r = await crm(env, url.searchParams); return json({ next: r.next, orders: r.orders.map(o => Object.assign({ d: o.d, c: o.c, a: o.a, r: o.r, mk: o.market_id || '', it: o.it }, url.searchParams.get('dbg') ? { pay: o.pay, dc: o.dc, sh: o.sh, raw: o.raw } : {})) }, cors); }   // dbg=1: 가격 확인용 (결제 금액 · 할인 · 품목 가격 나눠 보기, 손님 정보 없음)
      if (req.method === 'GET' && url.pathname === '/naver/start') return naverStart(env, url);   // 네이버로 로그인: 네이버 창으로 보내요
      if (req.method === 'GET' && url.pathname === '/naver/cb') return naverCb(env, url);         // 네이버에서 돌아오면 Firebase 출입증을 만들어 사이트로 돌려보내요
      if (url.pathname === '/ph/in') return phIn(env, url, req);
      if (req.method === 'POST' && /^\/ph\/app\/(join|up|ev|st|job|pic|bye)$/.test(url.pathname)) return json(await appRoute(env, url.pathname.slice(8), req), { 'Cache-Control': 'no-store' });   // 허브아이 문자 앱(가게 갤럭시)이 부르는 곳 · 연결할 때 받은 열쇠가 맞을 때만
      if (url.pathname === '/ph/gw/in' && req.method === 'POST') return gwIn(env, url, req);   // SMS Gateway 앱이 문자가 오면 여기로 알려요 (연결할 때 만든 비밀 값이 맞을 때만)   // 가게 갤럭시 휴대폰이 전화 · 문자가 오면 여기로 알려요 (연결 열쇠가 맞을 때만 · 받기만)
      const who = await checkUser(req, env);                       // 로그인한 사람인지 확인
      if (url.pathname === '/ph/app/code' && req.method === 'POST') { needAdmin(who); return json(await appCode(env, who), cors); }   // 허브아이 문자 앱: 6자리 연결 번호 (관리자 · 10분)
      if (url.pathname === '/ph/app/off' && req.method === 'POST') { needAdmin(who); return json(await appOff(env), cors); }
      if (url.pathname === '/ph/key' && req.method === 'POST') { needAdmin(who); return json(await phKey(env, url, who), cors); }   // 휴대폰 연결 열쇠 새로 만들기 (관리자 · 만들 때 한 번만 보여 줘요)
      if (url.pathname === '/ph/off' && req.method === 'POST') { needAdmin(who); await env.TOKENS.delete('ph:key'); return json({ ok: true }, cors); }   // 연결 끊기 (열쇠 지움)
      if (url.pathname === '/ph/clear' && req.method === 'POST') { needAdmin(who); await env.TOKENS.delete('ph:list'); return json({ ok: true }, cors); }   // 받은 전화 · 문자 기록 지우기
      if (url.pathname === '/ph/gw/set' && req.method === 'POST') { needAdmin(who); return json(await gwSet(env, url, await req.json(), who), cors); }   // SMS Gateway 앱 아이디 · 비밀번호 넣기 (관리자 · KV에만)
      if (url.pathname === '/ph/gw/off' && req.method === 'POST') { needAdmin(who); return json(await gwOff(env, url), cors); }
      if (url.pathname === '/ph/gw/state' && req.method === 'POST') { needAdmin(who); return json(await gwState(env, await req.json()), cors); }   // 보낸 문자가 실제로 나갔는지 (10개까지)
      if (url.pathname === '/ph/hook' && req.method === 'POST') { needAdmin(who); return json(await phHook(env, await req.json(), who), cors); }   // 문자 보내기: 가게 휴대폰(매크로드로이드) 웹훅 주소 넣기 · 빼기 (관리자)
      if (url.pathname === '/ph/send' && req.method === 'POST') { needAdmin(who); return json(await phSend(env, await req.json(), who), cors); }   // 문자 보내기: 가게 휴대폰에 '이 번호로 이 문자 보내'라고 알려요 (관리자 · 한 번에 10명 · 번호 · 내용은 저장 안 해요)
      if (url.pathname === '/ph/list') { if (who.lvl === 'guest') throw fail(403, 'role', '전화 · 문자 기록은 관리자만 볼 수 있어요'); return json(await phList(env), cors); }
      if (url.pathname === '/ai' && req.method === 'POST') return await aiChat(env, await req.json(), who, cors);   // AI 상담사: 로그인 등급을 보고 답해요 (하루 100번 · 가게 전체)
      if (url.pathname === '/ai/left') return json(await aiLeft(env, who), cors);
      if (url.pathname === '/push' && req.method === 'POST') return json(await pushRoute(env, await req.json(), who), cors);   // 상태창 알림(푸시): 자동 품절 알림 · 시험 알림
      if (url.pathname === '/status') return json(await status(env, who), cors);
      if (url.pathname === '/auth-url') { needAdmin(who); return json({ url: authUrl(env, url.searchParams.get('state') || '') }, cors); }
      if (url.pathname === '/exchange' && req.method === 'POST') { needAdmin(who); const { code } = await req.json(); return json(await exchange(env, code), cors); }
      if (url.pathname === '/orders') return json(await orders(env, url.searchParams), cors);
      if (url.pathname === '/bytrack') return json(await byTrack(env, url.searchParams), cors);
      const fbSite = url.searchParams.get('site') === 'farm' ? 'farm' : 'hi';   // 개선 메모: 허브아이(hi) · 허브다섯메(farm) 따로 모아요
      if (url.pathname === '/fb' && req.method === 'POST') return json(await fbAdd(env, await req.json(), who, fbSite), cors);
      if (url.pathname === '/fb') return json(await fbList(env, fbSite), cors);
      if (url.pathname === '/fb/cm' && req.method === 'POST') return json(await fbCm(env, await req.json(), who, fbSite), cors);   // 개선 메모에 이어서 의견 달기
      if (url.pathname === '/fb/del' && req.method === 'POST') return json(await fbDel(env, await req.json(), who, fbSite), cors);   // 개선 메모 지우기: 쓴 사람 또는 관리자
      if (url.pathname === '/fb/st' && req.method === 'POST') { needAdmin(who); return json(await fbSt(env, await req.json(), fbSite), cors); }
      if (url.pathname === '/fb/link') { needAdmin(who); return json(await fbLink(env, url, url.searchParams.get('new') === '1'), cors); }
      if (url.pathname === '/claimord') return json(await claimOrd(env, url.searchParams), cors);   // 취소 · 반품 카드 눌렀을 때 주문 정보 (결제자 이름은 화면에만, 저장 안 해요)
      if (url.pathname === '/hold' && req.method === 'POST') { needAdmin(who); return json(await holdSet(env, await req.json()), cors); }   // 날짜 지정 주문: 배송보류 + 희망배송일 (관리자만)
      if (url.pathname === '/hold/release' && req.method === 'POST') { needAdmin(who); return json(await holdRelease(env, (await req.json()).ids, '직접'), cors); }
      if (url.pathname === '/holds') return json(await holdList(env), cors);
      if (url.pathname === '/oaddr' && req.method === 'POST') { needAdmin(who); return json(await oAddr(env, await req.json(), who), cors); }   // 주문 배송지 바꾸기 (관리자만 · 택배 나가기 전까지)
      if (url.pathname === '/reship' && req.method === 'POST') { needAdmin(who); return json(await reship(env, await req.json(), who), cors); }   // 이슈 재배송: 송장 등록을 해 보고, 메모로도 남겨요 (관리자만)
      if (url.pathname === '/omemo' && req.method === 'POST') return json(await oMemoAdd(env, await req.json(), who), cors);   // 주문 메모 남기기 (카페24 관리자 메모)
      if (url.pathname === '/omemo') return json(await oMemoList(env, url.searchParams.get('order_id')), cors);
      if (url.pathname === '/oship' && req.method === 'POST') { needAdmin(who); return json(await oShip(env, await req.json()), cors); }   // 배송대기 → 배송중 · 배송중 → 배송완료 (관리자)
      if (url.pathname === '/ostmove' && req.method === 'POST') { needAdmin(who); return json(await ostMove(env, await req.json()), cors); }   // 입금전 · 상품준비중 → 배송준비중 (관리자만)
      if (url.pathname === '/ostorders') return json(await ostOrders(env, url.searchParams.get('code')), cors);   // 그 상태(배송준비중)인 주문 전부 (화면에만 보여 주고 저장 안 해요)
      if (url.pathname === '/ostids') return json(await ostIds(env, url.searchParams.get('code')), cors);   // 상태별 주문 번호 · 결제 시각만 (이름 · 연락처 없음)
      if (url.pathname === '/ostatus') return json(await ostatus(env, url.searchParams.get('fresh') === '1'), cors);
      if (url.pathname === '/ocount') return json(await oCount(env, url.searchParams), cors);   // 홈 주문 조회: 기간 안 상태별 주문 수 (배송완료 · 취소 · 반품 · 교환 포함)
      if (url.pathname === '/olist') return json(await oList(env, url.searchParams), cors);   // 홈 주문 조회: 배송대기 · 배송중 · 배송완료 주문 (받는 분 · 송장, 저장 안 해요)
      if (url.pathname === '/reviews') return json(await reviews(env, url.searchParams), cors);
      if (url.pathname === '/claims') return json(await claims(env, url.searchParams), cors);
      if (url.pathname === '/crm') { needAdmin(who); return json(await crm(env, url.searchParams), cors); }
      if (url.pathname === '/who') { needAdmin(who); return json(await whoIs(env, url.searchParams), cors); }
      if (url.pathname === '/img' && req.method === 'POST') { needAdmin(who); return json(await imgPut(env, await req.json(), url), cors); }
      if (url.pathname === '/boards') { needAdmin(who); return json(await boards(env), cors); }
      if (url.pathname === '/notice' && req.method === 'POST') { needAdmin(who); return json(await noticePost(env, await req.json()), cors); }
      if (url.pathname === '/notice/del' && req.method === 'POST') { needAdmin(who); return json(await noticeDel(env, await req.json()), cors); }
      if (url.pathname === '/wish' && req.method === 'POST') { needAdmin(who); return json(await wish(env, await req.json()), cors); }
      if (url.pathname === '/shipments' && req.method === 'POST') return json(await shipments(env, await req.json(), who), cors);
      if (url.pathname === '/market/cfg') { if (req.method === 'POST') { needAdmin(who); return json(await mkSetCfg(env, await req.json()), cors); } return json(await mkCfgOut(env), cors); }
      if (url.pathname === '/market/trend' && req.method === 'POST') return json(await mkTrend(env, await req.json()), cors);
      if (url.pathname === '/sale/list') return json(await saleList(env, url.searchParams), cors);   // 판매 관리: 상품 · 옵션 목록 (100개씩)
      if (url.pathname === '/sale/one') return json(await saleOne(env, url.searchParams.get('no')), cors);   // 판매 관리: 상품 하나 (수정 창 열 때 수량까지 새로)
      if (url.pathname === '/sale/cats') return json(await saleCats(env, url.searchParams.get('fresh') === '1'), cors);   // 판매 관리: 카테고리 → 상품번호
      if (url.pathname === '/sale/save' && req.method === 'POST') { needAdmin(who); return json(await saleSave(env, await req.json()), cors); }   // 품절 · 판매 재개 · 가격 · 수량 (관리자만)
      if (url.pathname === '/disconnect' && req.method === 'POST') { needAdmin(who); await env.TOKENS.delete('tok'); return json({ ok: true }, cors); }
      return json({ error: 'not_found' }, cors, 404);
    } catch (e) {
      return json({ error: e.code || 'error', message: e.message || String(e) }, cors, e.status || 500);
    }
  },
  async scheduled(event, env, ctx) {   // 매일 새벽 3시: 토큰 갱신 + 보낼 날이 된 날짜 지정 주문 보류 풀기 / (매시간 크론을 더 걸면) 토큰이 1시간 안에 끝날 때만 미리 갱신
    const daily = event.cron === '0 18 * * *';
    ctx.waitUntil((async () => {
      try { const t = JSON.parse((await env.TOKENS.get('tok')) || 'null'); if (t && (daily || kst(t.expires_at) - Date.now() < 70 * 60e3)) await refresh(env); } catch (e) {}
      if (daily) { try { await holdDue(env); } catch (e) {} }
      try { await pushAv(env, { cron: true }); } catch (e) {}   // 확인 안 한 자동 품절 알림은 1시간마다 다시 (밤에 쉬는 시간은 설정대로)
      try { await appClean(env); } catch (e) {}   // 문자 앱: 다 끝난 보내기 기록(잠근 글) 지우기
      try { await pushCron(env); } catch (e) {}   // 사이트가 꺼져 있어도: 할 일 시간 · 저녁 6시 남은 일 · 아침 8시 오늘 예약 · 안 보낸 카톡 주문 · 거래처 알림
    })());
  }
};

function corsHeaders(req, env) {
  const o = req.headers.get('Origin') || '', allow = String(env.ALLOWED_ORIGIN || '').split(',').map(s => s.trim()).filter(Boolean);
  return { 'Access-Control-Allow-Origin': allow.includes(o) ? o : (allow[0] || ''), 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Expose-Headers': 'X-AI-Used, X-AI-Me', 'Vary': 'Origin' };
}
const json = (data, cors, status = 200) => new Response(JSON.stringify(data), { status, headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, cors) });
const fail = (status, code, message) => { const e = new Error(message); e.status = status; e.code = code; return e; };

// ---------- 사이트 로그인 확인: 그 사람의 Firebase 토큰으로 자기 계정 문서(members/이메일)를 읽어 봐요 ----------
async function checkUser(req, env) {
  const m = (req.headers.get('Authorization') || '').match(/^Bearer\s+(.+)$/); if (!m) throw fail(401, 'login', '사이트에 로그인해 주세요');
  const tok = m[1], p64 = (tok.split('.')[1] || '').replace(/-/g, '+').replace(/_/g, '/'), payload = JSON.parse(decodeURIComponent(escape(atob(p64 + '='.repeat((4 - p64.length % 4) % 4)))));
  const nv = payload.firebase && payload.firebase.sign_in_provider === 'custom' && /^naver:/.test(String(payload.user_id || payload.sub || ''));   // 네이버로 들어온 사람은 nmail(네이버 메일)로 알아봐요
  const email = String((nv ? payload.nmail : payload.email) || '').toLowerCase(); if (!email) throw fail(401, 'login', '로그인 정보를 확인할 수 없어요');
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT}/databases/(default)/documents/members/${encodeURIComponent(email)}`, { headers: { Authorization: 'Bearer ' + tok } });
  if (r.status === 401) throw fail(401, 'login', '로그인이 오래됐어요. 로그아웃 후 다시 로그인해 주세요');
  if (r.status === 404) throw fail(403, 'member', '계정 목록에 없는 계정이에요 (' + email.replace(/@herb5-order\.firebaseapp\.com$/, '') + ') — 서버관리자에게 계정 관리에서 추가해 달라고 해 주세요');
  if (!r.ok) throw fail(403, 'member', '이 계정은 사용할 수 없어요 (계정 확인 ' + r.status + (env.FIREBASE_PROJECT ? '' : ' · Cloudflare 변수 FIREBASE_PROJECT가 비어 있어요') + ')');
  const doc = await r.json(), role = doc.fields && doc.fields.role && doc.fields.role.stringValue;
  const lvl = role === 'super' || (!nv && email.split('@')[0] === AI_SUPER) ? 'super' : role === 'admin' ? 'admin' : 'guest';   // AI 상담사가 등급별로 답할 때 써요
  return { email, lvl, role: role === 'admin' || role === 'super' ? 'admin' : 'guest' };   // 서버관리자 · 관리자 = 관리자 권한
}

// ---------- 가게 휴대폰(갤럭시) 연결: 전화 · 문자 받기 (사용자 요청 2026-12-22 · 받기만 · 30일 보관) ----------
// 휴대폰의 자동화 앱이 전화 · 문자가 오면 GET/POST /ph/in?k=열쇠&t=call|sms&n=번호&m=문자 내용 으로 알려요.
// 열쇠는 만들 때 사이트에 한 번만 보여 주고, 서버에는 지문(해시)만 둬요. 기록은 KV 'ph:list'에 30일만(손님 번호 · 문자 내용이라 게스트는 못 봐요).
const PH_DAYS = 30, PH_MAX = 1500, PH_DAYMAX = 300;   // KV 쓰기는 하루 1,000번까지라 하루 300건까지만 받아요
async function phHash(k) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('herb5-ph|' + k)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
async function phKey(env, url, who) { const a = new Uint8Array(20); crypto.getRandomValues(a); const key = [...a].map(x => x.toString(16).padStart(2, '0')).join('');
  await env.TOKENS.put('ph:key', JSON.stringify({ h: await phHash(key), at: new Date().toISOString(), by: who.email.split('@')[0] }));
  return { key, base: url.origin + '/ph/in' }; }
async function phIn(env, url, req) { const txt = (t, st) => new Response(t, { status: st || 200, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  let q = Object.fromEntries(url.searchParams); if (req.method === 'POST') { try { const b = await req.json(); if (b && typeof b === 'object') q = Object.assign(q, b); } catch (e) {} }
  const K = JSON.parse((await env.TOKENS.get('ph:key')) || 'null'), k = String(q.k || ''); if (!K || !k || (await phHash(k)) !== K.h) return txt('no', 403);
  if (q.t === 'ping') { await env.TOKENS.put('ph:ping', new Date().toISOString()); return txt('ok'); }   // 연결 시험
  if (await appOn(env)) return txt('ok');   // 우리 앱이 이어져 있으면 우리 앱이 알려요 (두 번 뜨지 않게)
  const t = q.t === 'call' ? 'call' : q.t === 'sms' ? 'sms' : ''; if (!t) return txt('bad', 400);
  const n = String(q.n || '').replace(/[^0-9+]/g, '').replace(/^\+82/, '0').slice(0, 16), m = t === 'sms' ? String(q.m || '').slice(0, 500) : '';
  if (n.length < 3 || /^\[|^\{/.test(String(q.n || ''))) return txt('bad', 400);   // 번호 자리에 글자가 그대로 오면(자동화 앱 설정이 덜 됨) 안 받아요
  const r = await phAdd(env, t, n, m); return r === 'full' ? txt('full', 429) : txt('ok'); }
async function phAdd(env, t, n, m) { const txt = x => x;
  const D = JSON.parse((await env.TOKENS.get('ph:list')) || '{}'), day = kstDay(), cut = Date.now() - PH_DAYS * 864e5; if (D.day !== day) { D.day = day; D.cnt = 0; }
  if ((D.cnt || 0) >= PH_DAYMAX) return 'full';
  const L = (D.items || []).filter(x => Date.parse(x.at) > cut), last = L[0];
  if (last && last.t === t && last.n === n && last.m === m && Date.now() - Date.parse(last.at) < 20000) return txt('ok');   // 같은 알림이 두 번 오면 한 번만
  L.unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), t, n, m, at: new Date().toISOString() });
  D.items = L.slice(0, PH_MAX); D.cnt = (D.cnt || 0) + 1; await env.TOKENS.put('ph:list', JSON.stringify(D)); return txt('ok'); }
// 문자 보내기 (사용자 요청 2026-12-22 '단체문자도 MacroDroid로'): 매크로드로이드 웹훅 주소(https://trigger.macrodroid.com/기기번호/herb5send)로 num · msg를 넘기면 휴대폰이 문자를 보내요.
// 웹훅 주소는 KV 'ph:hook'에만(코드 · 대화 X) · 받는 번호 · 문자 내용은 어디에도 저장 안 해요 · 하루 PH_SENDMAX건까지(KV 'ph:sent' {day, n})
const PH_SENDMAX = 400, PH_HOOK_RE = /^https:\/\/trigger\.macrodroid\.com\/[^\s\/?#]{4,120}(\/[^\s\/?#]{1,120}){1,4}$/;   // 기기 번호 / 매크로 이름표(한글 · 대문자도 받아요)
// ── SMS Gateway for Android(sms-gate.app · 무료 앱 · 클라우드 방식)로 문자 보내기 · 받기 (사용자 요청 2026-12-22 'SMS Gateway로 바꿔줘' — 사진 문자 MMS가 돼요)
// 앱 아이디 · 비밀번호는 KV 'ph:gw' {u, p, wh(받기 비밀 값), at, by}에만 — 코드 · 대화 · 응답에 안 남겨요. 전화 알림은 이 앱에 없어서 매크로드로이드 /ph/in 그대로.
const GW = 'https://api.sms-gate.app/3rdparty/v1', gwAuth = G => ({ Authorization: 'Basic ' + btoa(unescape(encodeURIComponent(G.u + ':' + G.p))), 'Content-Type': 'application/json' });
const gwGet = async env => JSON.parse((await env.TOKENS.get('ph:gw')) || 'null');
async function gwHooksDel(G, origin) { try { const r = await fetch(GW + '/webhooks', { headers: gwAuth(G) }); if (!r.ok) return; const L = await r.json(); for (const h of (Array.isArray(L) ? L : []).filter(h => String(h.url || '').startsWith(origin + '/ph/gw/in')).slice(0, 8)) await fetch(GW + '/webhooks/' + encodeURIComponent(h.id), { method: 'DELETE', headers: gwAuth(G) }); } catch (e) {} }
async function gwSet(env, url, b, who) { const u = String((b && b.user) || '').trim(), p = String((b && b.pass) || '').trim(); if (!u || !p || u.length > 80 || p.length > 120) throw fail(400, 'gw', '앱에 보이는 아이디와 비밀번호를 둘 다 넣어 주세요');
  const a = new Uint8Array(20); crypto.getRandomValues(a); const G = { u, p, wh: [...a].map(x => x.toString(16).padStart(2, '0')).join(''), at: new Date().toISOString(), by: who.email.split('@')[0] };
  const r = await fetch(GW + '/devices', { headers: gwAuth(G) }); if (r.status === 401 || r.status === 403) throw fail(400, 'gw', '아이디나 비밀번호가 달라요 · 앱 화면의 Cloud Server 칸을 다시 봐 주세요'); if (!r.ok) throw fail(502, 'gw', 'SMS Gateway 서버가 답하지 않아요 (' + r.status + ') · 잠시 뒤 다시 해 주세요');
  const dev = await r.json().catch(() => []); await gwHooksDel(G, url.origin);
  const h = await fetch(GW + '/webhooks', { method: 'POST', headers: gwAuth(G), body: JSON.stringify({ url: url.origin + '/ph/gw/in?k=' + G.wh, event: 'sms:received' }) });
  await env.TOKENS.put('ph:gw', JSON.stringify(G)); return { ok: true, devices: Array.isArray(dev) ? dev.length : 0, recv: h.ok }; }
async function gwOff(env, url) { const G = await gwGet(env); if (G) await gwHooksDel(G, url.origin); await env.TOKENS.delete('ph:gw'); return { ok: true }; }
async function gwIn(env, url, req) { const G = await gwGet(env), k = url.searchParams.get('k') || ''; if (!G || !k || k.length !== G.wh.length || k !== G.wh) return new Response('no', { status: 403 });
  let b = {}; try { b = await req.json(); } catch (e) {} const P = b.payload || {};
  if (b.event === 'sms:received' && !(await appOn(env))) { const n = String(P.sender || P.phoneNumber || '').replace(/[^0-9+]/g, '').replace(/^\+82/, '0').slice(0, 16), m = String(P.message || '').slice(0, 500); if (n.length >= 3) await phAdd(env, 'sms', n, m); }
  return new Response('ok'); }
async function gwState(env, b) { const own = (Array.isArray(b && b.ids) ? b.ids : []).slice(0, 10).map(String).filter(x => APP_ID.test(x)); if (own.length) return appState(env, own);
  const G = await gwGet(env); if (!G) throw fail(400, 'gw', '문자 보내기 연결이 없어요'); const ids = (Array.isArray(b && b.ids) ? b.ids : []).slice(0, 10).map(String).filter(x => /^[\w-]{6,64}$/.test(x)), out = {};
  for (const id of ids) { try { const r = await fetch(GW + '/messages/' + id, { headers: gwAuth(G) }); if (!r.ok) { out[id] = r.status === 404 ? 'Failed' : 'Unknown'; continue; } const d = await r.json(); out[id] = String(d.state || 'Unknown'); const rc = (d.recipients || [])[0]; if (rc && rc.error) out[id + ':e'] = String(rc.error).slice(0, 80); } catch (e) { out[id] = 'Unknown'; } }
  return { st: out }; }
async function gwSend(env, G, L, img, S) { const out = [], ids = []; let ok = 0; const att = img && typeof img.d === 'string' && img.d.length < 1400000 && /^image\/(jpeg|png)$/.test(img.t || '') ? [{ contentType: img.t, name: img.t === 'image/png' ? 'photo.png' : 'photo.jpg', data: img.d }] : null;
  for (const x of L) { if (!/^0(1\d|50\d)\d{7,8}$/.test(x.n) || (!x.m.trim() && !att)) { out.push('bad'); ids.push(''); continue; }
    const body = Object.assign({ phoneNumbers: ['+82' + x.n.slice(1)], ttl: 180, withDeliveryReport: false }, att ? { mmsMessage: Object.assign({ attachments: att }, x.m.trim() ? { text: x.m } : {}) } : { textMessage: { text: x.m } });
    try { const r = await fetch(GW + '/messages', { method: 'POST', headers: gwAuth(G), body: JSON.stringify(body) }); if (r.ok) { const d = await r.json().catch(() => ({})); out.push('q'); ids.push(String(d.id || '')); ok++; } else { out.push('fail'); ids.push(''); } } catch (e) { out.push('fail'); ids.push(''); } }
  if (ok) { S.n = (S.n || 0) + ok; await env.TOKENS.put('ph:sent', JSON.stringify(S)); }
  return { res: out, ids, today: S.n || 0, max: PH_SENDMAX, gw: true, mms: !!att }; }
// ── 허브아이 문자 앱 (사용자 요청 2026-12-24 '우리가 만들면 더 편할 거 같아서') — 원본 android/herb5-sms
// 연결: 사이트 6자리 번호(10분 · 8번 틀리면 끝) → 앱이 /join → 32바이트 열쇠를 한 번만 줘요. 보내기: 번호 · 글을 그 열쇠로 잠가(AES-GCM) FCM으로 → 앱이 풀어서 보내고 /st로 결과를 알려요.
// 저장: Firestore 'phoneapp'(보안 규칙에 없어서 사이트 · 직원은 못 읽어요 · 서버만) dev {key, tok, name, seen, sw, v} · pair {h, exp, tries} · b… = 보낸 묶음 상태(긴 글은 잠근 채로, 1시간 안에 지움)
const APP_ID = /^ha[0-9a-f]{12}-\d$/, APP_FCM = 3000;
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''), rnd = n => crypto.getRandomValues(new Uint8Array(n)), b64 = b => { const u = new Uint8Array(b); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
const shaHex = async t => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
const same = (a, b) => { a = String(a); b = String(b); if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const fvs = v => v === null || v === undefined ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: String(Math.round(v)) } : typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fvs(x)])) } } : { stringValue: String(v) };
async function paUrl(env) { await gAccess(env); return `projects/${env.FIREBASE_PROJECT || gTok.p}/databases/(default)/documents`; }
async function paGet(env, id) { const t = await gAccess(env), r = await fetch('https://firestore.googleapis.com/v1/' + await paUrl(env) + '/phoneapp/' + id, { headers: { Authorization: 'Bearer ' + t } }); if (r.status === 404) return null; if (!r.ok) throw fail(502, 'app_fs', '저장소를 못 읽었어요 (' + r.status + ')'); const d = await r.json(); return { v: fsv({ mapValue: { fields: d.fields || {} } }), t: d.updateTime }; }
async function paPut(env, W) {   // W = [{id, set, mask?, at?(이때 그대로일 때만), del?}]
  const t = await gAccess(env), base = await paUrl(env), writes = W.map(w => { const name = base + '/phoneapp/' + w.id, o = w.del ? { delete: name } : { update: { name, fields: fvs(w.set).mapValue.fields } }; if (w.mask) o.updateMask = { fieldPaths: w.mask }; if (w.at) o.currentDocument = { updateTime: w.at }; else if (w.must) o.currentDocument = { exists: true }; return o; });
  const r = await fetch('https://firestore.googleapis.com/v1/' + base + ':commit', { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify({ writes }) }); return r.ok; }
async function appGet(env) { if (!env.FIREBASE_SA) return null; const d = await paGet(env, 'dev'); return d && d.v && d.v.key ? d.v : null; }
async function appOn(env) { try { return !!(await appGet(env)); } catch (e) { return false; } }
async function appCode(env, who) { if (!env.FIREBASE_SA) throw fail(500, 'push_sa', 'Cloudflare에 FIREBASE_SA가 없어서 앱을 이을 수 없어요'); let n; do { n = crypto.getRandomValues(new Uint32Array(1))[0]; } while (n >= 4294000000); const c = String(n % 1000000).padStart(6, '0');
  if (!(await paPut(env, [{ id: 'pair', set: { h: await shaHex('pair|' + c), exp: Date.now() + 600e3, tries: 0, by: who.email.split('@')[0] } }]))) throw fail(502, 'app_fs', '연결 번호를 저장하지 못했어요'); return { code: c, sec: 600 }; }
async function appJoin(env, b) { const c = String(b.c || ''), tok = String(b.tok || ''); if (!/^\d{6}$/.test(c) || !/^[\w:-]{60,400}$/.test(tok)) throw fail(400, 'join', '연결 번호 6자리를 넣어 주세요');
  const P = await paGet(env, 'pair'); if (!P || !P.v.h || P.v.exp < Date.now() || P.v.tries >= 8) throw fail(410, 'code_old', '연결 번호가 끝났어요 · 사이트에서 새로 만들어 주세요');
  const ok = same(await shaHex('pair|' + c), P.v.h); if (!ok) { await paPut(env, [{ id: 'pair', set: { tries: P.v.tries + 1 }, mask: ['tries'], at: P.t }]); throw fail(400, 'code_bad', '번호가 달라요 · 사이트에 나온 번호를 다시 봐 주세요'); }
  const key = hex(rnd(32)), at = new Date().toISOString(); if (!(await paPut(env, [{ id: 'pair', del: 1, at: P.t }, { id: 'dev', set: { key, auth: await shaHex('auth|' + key), tok, name: String(b.name || '갤럭시').slice(0, 40), v: String(b.v || '').slice(0, 12), at, seen: at, by: P.v.by || '', sw: 'on', bad: '' } }]))) throw fail(409, 'join', '다시 한 번 눌러 주세요'); return { ok: true, key }; }
async function appFcm(env, tok, data) { const t = await gAccess(env), r = await fetch(`https://fcm.googleapis.com/v1/projects/${env.FIREBASE_PROJECT || gTok.p}/messages:send`, { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify({ message: { token: tok, data, android: { priority: 'high', ttl: '60s' } } }) });
  if (r.ok) return ''; const j = JSON.stringify(await r.json().catch(() => ({}))); return r.status === 404 || /UNREGISTERED/.test(j) ? 'gone' : 'fail'; }
async function appOff(env) { const A = await appGet(env); if (A) { try { await appFcm(env, A.tok, { k: 'off', a: (await shaHex('off|' + A.key)).slice(0, 32) }); } catch (e) {} await paPut(env, [{ id: 'dev', del: 1 }]); } return { ok: true }; }
async function appLock(key, obj) { const k = await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', new TextEncoder().encode('enc|' + key)), 'AES-GCM', false, ['encrypt']), iv = rnd(12), ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(JSON.stringify(obj))), o = new Uint8Array(12 + ct.byteLength); o.set(iv); o.set(new Uint8Array(ct), 12); return b64(o); }
const appPic = A => !!A && parseFloat(A.v) >= 1.1, APP_PIC = 900e3;   // 앱 1.1부터 사진 문자(MMS)를 직접 보내요
async function appSend(env, A, L, S, img) { if (A.sw === 'off') throw fail(400, 'app_sw', '휴대폰 앱에서 문자 보내기가 꺼져 있어요'); let p = ''; if (img) { const d = String(img.d || ''); if (!/^image\/(jpeg|png)$/.test(String(img.t || '')) || !d || d.length > APP_PIC || !/^[A-Za-z0-9+/=]+$/.test(d)) throw fail(400, 'pic', '사진을 보낼 수 없어요 · 더 작은 사진으로 바꿔 주세요'); p = 'hp' + (await shaHex('pic|' + d)).slice(0, 12); }   // 같은 사진은 휴대폰이 한 번만 받아요
  const bid = 'ha' + hex(rnd(6)), st = {}, d = {}, res = [], ids = [], go = []; let ok = 0;
  for (const [i, x] of L.entries()) { if (!/^0(1\d|50\d)\d{7,8}$/.test(x.n) || !x.m.trim()) { res.push('bad'); ids.push(''); continue; } const id = bid + '-' + i, c = await appLock(A.key, Object.assign({ id, n: x.n, m: x.m, t: Date.now() }, p ? { p } : {})); st['s' + i] = 'Pending'; if (c.length > APP_FCM) d['d' + i] = c; go.push([i, id, c]); res.push('q'); ids.push(id); }
  if (go.length && !(await paPut(env, [{ id: bid, set: { at: Date.now(), s: st, d } }].concat(p ? [{ id: p, set: { at: Date.now(), pic: String(img.d) } }] : [])))) throw fail(502, 'app_fs', '보낼 준비를 하지 못했어요 · 잠시 뒤 다시 해 주세요');
  for (const [i, id, c] of go) { const r = await appFcm(env, A.tok, c.length > APP_FCM ? { k: 's', id } : { k: 's', id, d: c }).catch(() => 'fail'); if (!r) { ok++; continue; } res[i] = 'fail'; ids[i] = ''; if (r === 'gone') { if (!ok) throw fail(400, 'app_gone', '휴대폰 앱이 답하지 않아요 · 앱을 한 번 열어 주세요'); break; } }
  if (ok) { S.n = (S.n || 0) + ok; await env.TOKENS.put('ph:sent', JSON.stringify(S)); }
  return { res, ids, today: S.n || 0, max: PH_SENDMAX, gw: true, app: true, mms: !!p }; }
async function appState(env, ids) { const out = {}, D = {}; for (const b of [...new Set(ids.map(x => x.slice(0, 14)))].slice(0, 5)) D[b] = await paGet(env, b);
  ids.forEach(id => { const x = D[id.slice(0, 14)], v = x && x.v.s ? String(x.v.s['s' + id.slice(15)] || '') : ''; out[id] = v ? v.split('|')[0] : 'Unknown'; if (v.includes('|')) out[id + ':e'] = v.split('|')[1]; }); return { st: out }; }
async function appRoute(env, k, req) { let b = {}; try { b = await req.json(); } catch (e) {} if (!b || typeof b !== 'object') b = {}; if (k === 'join') return appJoin(env, b);
  const A = await appGet(env); if (!A || !same(req.headers.get('X-Herb5-App') || '', A.auth || '')) throw fail(401, 'app_key', '연결이 끊겼어요 · 다시 이어 주세요');
  const seen = new Date().toISOString();
  if (k === 'bye') { await paPut(env, [{ id: 'dev', del: 1 }]); return { ok: true }; }
  if (k === 'up') { const s = { seen, v: String(b.v || '').slice(0, 12), sw: b.sw === 'off' ? 'off' : 'on', bad: String(b.bad || '').slice(0, 40) }; if (/^[\w:-]{60,400}$/.test(String(b.tok || ''))) s.tok = String(b.tok); await paPut(env, [{ id: 'dev', set: s, mask: Object.keys(s), must: 1 }]); return { ok: true }; }
  if (k === 'ev') { const t = b.t === 'call' ? 'call' : b.t === 'sms' ? 'sms' : '', n = String(b.n || '').replace(/[^0-9+]/g, '').replace(/^\+82/, '0').slice(0, 16); if (!t || n.length < 3) return { ok: false };
    await phAdd(env, t, n, t === 'sms' ? String(b.m || '').slice(0, 500) : ''); return { ok: true }; }
  if (k === 'job') { const id = String(b.id || ''); if (!APP_ID.test(id)) throw fail(400, 'job', '모르는 문자예요'); const x = await paGet(env, id.slice(0, 14)), d = x && x.v.d && x.v.d['d' + id.slice(15)]; if (!d) throw fail(404, 'job', '없는 문자예요'); return { d }; }
  if (k === 'pic') { const id = String(b.id || ''); if (!/^hp[0-9a-f]{12}$/.test(id)) throw fail(400, 'pic', '모르는 사진이에요'); const x = await paGet(env, id); if (!x || !x.v.pic) throw fail(404, 'pic', '없는 사진이에요'); return { d: x.v.pic }; }
  if (k === 'st') { const by = {}; (Array.isArray(b.list) ? b.list : []).slice(0, 40).forEach(x => { const id = String((x && x.id) || ''); if (!APP_ID.test(id)) return; const s = x.s === 'Sent' ? 'Sent' : (x.s === 'Wait' ? 'Wait' : 'Failed') + (x.e ? '|' + String(x.e).replace(/[^\w-]/g, '').slice(0, 20) : ''); (by[id.slice(0, 14)] = by[id.slice(0, 14)] || {})['s' + id.slice(15)] = s; });
    for (const [bid, s] of Object.entries(by).slice(0, 8)) await paPut(env, [{ id: bid, set: { s }, mask: Object.keys(s).map(q => 's.' + q), must: 1 }]);
    await paPut(env, [{ id: 'dev', set: { seen }, mask: ['seen'], must: 1 }]); return { ok: true }; }
  throw fail(404, 'app', '없는 주소예요'); }
async function appClean(env) { if (!env.FIREBASE_SA) return; const t = await gAccess(env), r = await fetch('https://firestore.googleapis.com/v1/' + await paUrl(env) + '/phoneapp?pageSize=100&mask.fieldPaths=at', { headers: { Authorization: 'Bearer ' + t } }); if (!r.ok) return; const L = ((await r.json()).documents || []).map(d => ({ id: d.name.split('/').pop(), at: Number(d.fields && d.fields.at && d.fields.at.integerValue) || 0 })).filter(d => /^h[ap][0-9a-f]{12}$/.test(d.id) && d.at < Date.now() - 36e5); if (L.length) await paPut(env, L.map(d => ({ id: d.id, del: 1 }))); }
async function phHook(env, b, who) { const u = String((b && b.url) || '').replace(/\s+/g, '').replace(/^http:/i, 'https:').replace(/[?#].*$/, '').replace(/\/+$/, '');
  if (!u) { await env.TOKENS.delete('ph:hook'); return { ok: true, hook: false }; }
  if (!/^https:\/\/trigger\.macrodroid\.com\//.test(u)) throw fail(400, 'hook', '매크로드로이드 웹훅 주소가 아니에요 (https://trigger.macrodroid.com/… 로 시작해요)');
  if (/^https:\/\/trigger\.macrodroid\.com\/[^\s\/?#]+$/.test(u)) throw fail(400, 'hook', '주소 끝에 매크로 이름표가 빠졌어요 · 맨 끝에 /herb5send 를 붙여 주세요');
  if (!PH_HOOK_RE.test(u)) throw fail(400, 'hook', '주소 모양이 달라요 (글자 ' + u.length + '개 · / ' + (u.split('/').length - 3) + '칸) · https://trigger.macrodroid.com/기기번호/herb5send 처럼 생겨야 해요');
  await env.TOKENS.put('ph:hook', JSON.stringify({ u, at: new Date().toISOString(), by: who.email.split('@')[0] })); return { ok: true, hook: true }; }
async function phSend(env, b, who) { let A = null; try { A = await appGet(env); } catch (e) {} const pic = !!(b && b.img), own = A && (!pic || appPic(A)), G = own ? null : await gwGet(env), H = G || A ? null : JSON.parse((await env.TOKENS.get('ph:hook')) || 'null'); if (A && !own && !G) throw fail(400, 'mms', '사진 문자를 보내려면 허브아이 문자 앱을 새 것으로 깔아 주세요 (설정 › 휴대폰 연결)');
  if (!A && !G && !H) throw fail(400, 'hook', '문자 보내기 연결이 아직 없어요 (설정 › 휴대폰 연결)');
  const L = (Array.isArray(b && b.list) ? b.list : []).slice(0, 10).map(x => ({ n: String((x && x.n) || '').replace(/\D/g, ''), m: String((x && x.m) || '').slice(0, 1000) }));
  if (!L.length) throw fail(400, 'send', '보낼 번호가 없어요');
  const S = JSON.parse((await env.TOKENS.get('ph:sent')) || '{}'), day = kstDay(); if (S.day !== day) { S.day = day; S.n = 0; }
  if ((S.n || 0) + L.length > PH_SENDMAX) throw fail(429, 'send', '오늘 보낼 수 있는 양(' + PH_SENDMAX + '건)을 넘어요 · 오늘 ' + (S.n || 0) + '건 보냄');
  if (G) return gwSend(env, G, L, b && b.img, S);
  if (A) return appSend(env, A, L, S, pic ? b.img : null);
  const out = []; let ok = 0;
  for (const x of L) { if (!/^0(1\d|50\d)\d{7,8}$/.test(x.n) || !x.m.trim()) { out.push('bad'); continue; }
    try { const r = await fetch(encodeURI(H.u) + '?num=' + encodeURIComponent(x.n) + '&msg=' + encodeURIComponent(x.m)); if (r.ok) { out.push('ok'); ok++; } else out.push('fail'); } catch (e) { out.push('fail'); }
    await new Promise(r => setTimeout(r, 250)); }
  if (ok) { S.n = (S.n || 0) + ok; await env.TOKENS.put('ph:sent', JSON.stringify(S)); }
  return { res: out, today: S.n || 0, max: PH_SENDMAX }; }
async function phList(env) { const [k, l, pg, hk, sn, gw] = await Promise.all([env.TOKENS.get('ph:key'), env.TOKENS.get('ph:list'), env.TOKENS.get('ph:ping'), env.TOKENS.get('ph:hook'), env.TOKENS.get('ph:sent'), env.TOKENS.get('ph:gw')]), AP = await appGet(env).catch(() => null), GWK = JSON.parse(gw || 'null'), K = JSON.parse(k || 'null'), D = JSON.parse(l || '{}'), cut = Date.now() - PH_DAYS * 864e5, HK = JSON.parse(hk || 'null'), SN = JSON.parse(sn || '{}');
  return { app: AP ? { name: AP.name || '', seen: AP.seen || '', off: AP.sw === 'off', bad: AP.bad || '', v: AP.v || '' } : null, gw: !!GWK, gwAt: GWK ? GWK.at : '', hook: !!HK || !!GWK || !!AP, hookAt: HK ? HK.at : '', sentToday: SN.day === kstDay() ? SN.n || 0 : 0, sendMax: PH_SENDMAX, on: !!K, keyAt: K ? K.at : '', keyBy: K ? K.by : '', ping: pg || '', days: PH_DAYS, items: (D.items || []).filter(x => Date.parse(x.at) > cut) }; }

// ---------- 네이버로 로그인 (네이버 → 이 서버 → Firebase 출입증(custom token) → 사이트) ----------
// 네이버 비밀번호는 우리가 못 봐요. 네이버가 알려 준 '이메일'로 누구인지 알아보고, 계정 목록(members)에 그 이메일로 올라가요.
const NV_SITE = 'https://herb5-i.github.io/';
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64uStr = t => b64u(new TextEncoder().encode(t));
const unb64u = t => { t = t.replace(/-/g, '+').replace(/_/g, '/'); return atob(t + '='.repeat((4 - t.length % 4) % 4)); };
async function nvHmac(env, data) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode('nvstate:' + env.NAVER_LOGIN_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); return b64u(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(data))); }
const nvRet = r => { r = String(r || ''); return r.startsWith(NV_SITE) ? r.split('#')[0] : NV_SITE + 'herb5_order/shop/'; };
const nvBack = (ret, key, val) => new Response(null, { status: 302, headers: { Location: nvRet(ret) + '#' + key + '=' + encodeURIComponent(val), 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
async function naverStart(env, url) {
  const ret = nvRet(url.searchParams.get('ret'));
  if (!env.NAVER_LOGIN_ID || !env.NAVER_LOGIN_SECRET) return nvBack(ret, 'h5ne', 'Cloudflare에 NAVER_LOGIN_ID · NAVER_LOGIN_SECRET이 아직 없어요');
  if (!env.FIREBASE_SA) return nvBack(ret, 'h5ne', 'Cloudflare에 FIREBASE_SA(Firebase 서비스 계정 키)가 아직 없어요');
  const body = b64uStr(JSON.stringify({ r: ret, t: Date.now(), n: crypto.randomUUID() })), state = body + '.' + await nvHmac(env, body);
  const u = new URL('https://nid.naver.com/oauth2.0/authorize');
  u.searchParams.set('response_type', 'code'); u.searchParams.set('client_id', env.NAVER_LOGIN_ID); u.searchParams.set('redirect_uri', url.origin + '/naver/cb'); u.searchParams.set('state', state);
  return new Response(null, { status: 302, headers: { Location: u.toString(), 'Cache-Control': 'no-store' } });
}
async function naverCb(env, url) {
  const state = url.searchParams.get('state') || '', [body, sig] = state.split('.'); let st = null;
  try { if (body && sig && sig === await nvHmac(env, body)) st = JSON.parse(unb64u(body)); } catch (e) {}
  if (!st || Date.now() - st.t > 10 * 60e3) return nvBack('', 'h5ne', '로그인 시간이 지났어요. 다시 눌러 주세요');
  if (url.searchParams.get('error')) return nvBack(st.r, 'h5ne', '네이버 로그인을 취소했어요');
  try {
    const tq = new URLSearchParams({ grant_type: 'authorization_code', client_id: env.NAVER_LOGIN_ID, client_secret: env.NAVER_LOGIN_SECRET, code: url.searchParams.get('code') || '', state });
    const tr = await fetch('https://nid.naver.com/oauth2.0/token?' + tq.toString()), tj = await tr.json().catch(() => ({}));
    if (!tj.access_token) return nvBack(st.r, 'h5ne', '네이버 확인에 실패했어요 (' + (tj.error_description || tj.error || tr.status) + ')');
    const mr = await fetch('https://openapi.naver.com/v1/nid/me', { headers: { Authorization: 'Bearer ' + tj.access_token } }), mj = await mr.json().catch(() => ({})), me = mj.response || {};
    if (!me.id) return nvBack(st.r, 'h5ne', '네이버 계정 정보를 받지 못했어요');
    const mail = String(me.email || '').toLowerCase().trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return nvBack(st.r, 'h5ne', '네이버 이메일 제공에 동의해야 들어올 수 있어요. 다시 눌러 [이메일 주소]에 동의해 주세요');
    return nvBack(st.r, 'h5nt', await fbCustomToken(env, 'naver:' + me.id, { nmail: mail }));
  } catch (e) { return nvBack(st.r, 'h5ne', '네이버 로그인 중 오류: ' + (e.message || e)); }
}
async function fbCustomToken(env, uid, claims) {   // Firebase 출입증 (서비스 계정 키로 서명, 1시간짜리 — 사이트가 바로 로그인에 써요)
  let sa; try { sa = JSON.parse(env.FIREBASE_SA); } catch (e) { throw new Error('FIREBASE_SA 값이 JSON이 아니에요. 내려받은 파일 내용을 통째로 넣어 주세요'); }
  const pem = String(sa.private_key || '').replace(/-----[^-]+-----/g, '').replace(/\s+/g, ''), der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']), now = Math.floor(Date.now() / 1000);
  const head = b64uStr(JSON.stringify({ alg: 'RS256', typ: 'JWT' })), pay = b64uStr(JSON.stringify({ iss: sa.client_email, sub: sa.client_email, aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit', iat: now, exp: now + 3600, uid, claims }));
  return head + '.' + pay + '.' + b64u(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(head + '.' + pay)));
}
const needAdmin = who => { if (who.role !== 'admin') throw fail(403, 'admin', '관리자만 할 수 있어요'); };

// ---------- 카페24 토큰 ----------
const base = env => `https://${env.CAFE24_MALL_ID}.cafe24api.com/api/v2`;
const basic = env => 'Basic ' + btoa(env.CAFE24_CLIENT_ID + ':' + env.CAFE24_CLIENT_SECRET);
function authUrl(env, state) {
  const u = new URL(base(env) + '/oauth/authorize');
  u.searchParams.set('response_type', 'code'); u.searchParams.set('client_id', env.CAFE24_CLIENT_ID);
  u.searchParams.set('state', state); u.searchParams.set('redirect_uri', env.REDIRECT_URI);
  u.searchParams.set('scope', 'mall.read_order mall.write_order mall.read_shipping mall.read_community mall.write_community mall.read_product mall.write_product mall.read_category');
  u.searchParams.set('prompt', 'consent');   // 권한을 새로 더했을 때도 동의 화면을 다시 띄워서 새 권한을 받아요
  return u.toString();
}
async function tokenCall(env, body) {
  const r = await fetch(base(env) + '/oauth/token', { method: 'POST', headers: { Authorization: basic(env), 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
  const t = await r.json().catch(() => ({}));
  if (!r.ok || !t.access_token) throw fail(400, 'cafe24_token', '카페24 토큰을 받지 못했어요: ' + (t.error_description || t.error || r.status));
  await env.TOKENS.put('tok', JSON.stringify(t));
  return t;
}
async function exchange(env, code) {
  if (!code) throw fail(400, 'code', '인증 코드가 없어요');
  const t = await tokenCall(env, { grant_type: 'authorization_code', code, redirect_uri: env.REDIRECT_URI });
  return { ok: true, mall: t.mall_id, scopes: t.scopes, refresh_expires: t.refresh_token_expires_at };
}
async function refresh(env) {
  const t = JSON.parse((await env.TOKENS.get('tok')) || 'null'); if (!t) return null;
  return tokenCall(env, { grant_type: 'refresh_token', refresh_token: t.refresh_token });
}
const kst = s => new Date(String(s).replace(' ', 'T') + (/[+Z]/.test(String(s).slice(10)) ? '' : '+09:00')); // 카페24 시간은 한국 시간
// 토큰(2시간짜리)이 끝날 때 여러 요청이 한꺼번에 새 토큰을 받으려 하면, 카페24는 갱신표를 한 번만 받아 줘서 나머지가 실패해요 (12/7 · 12/8 기록으로 확인).
// ① 같은 곳에서 동시에 오면 갱신은 한 번만 ② 그래도 실패하면 잠깐 기다렸다가, 먼저 받은 요청이 저장한 새 토큰을 다시 읽어 써요.
let tokRefreshing = null;
const freshTok = t => t && t.access_token && kst(t.expires_at) - Date.now() > 5 * 60e3;
async function accessToken(env) {
  let t = JSON.parse((await env.TOKENS.get('tok')) || 'null');
  if (!t) throw fail(409, 'not_connected', '카페24가 아직 연결되지 않았어요. 관리자가 [카페24 연결]을 눌러 주세요');
  if (freshTok(t)) return t.access_token;
  if (kst(t.refresh_token_expires_at) < Date.now()) throw fail(409, 'expired', '카페24 연결이 끝났어요(2주 동안 안 씀). 관리자가 다시 [카페24 연결]을 눌러 주세요');
  try {
    if (!tokRefreshing) tokRefreshing = refresh(env).finally(() => { tokRefreshing = null; });
    return (await tokRefreshing).access_token;
  } catch (e) {
    for (const ms of [700, 1500, 3000]) {   // 다른 요청이 방금 새 토큰을 받았을 수 있어요
      await new Promise(r => setTimeout(r, ms));
      const t2 = JSON.parse((await env.TOKENS.get('tok')) || 'null');
      if (freshTok(t2)) return t2.access_token;
    }
    throw e;
  }
}
async function status(env, who) {
  const t = JSON.parse((await env.TOKENS.get('tok')) || 'null');
  return { role: who.role, connected: !!t && kst(t.refresh_token_expires_at) > Date.now(), mall: env.CAFE24_MALL_ID, refresh_expires: t ? t.refresh_token_expires_at : null, scopes: t ? t.scopes || [] : [] };
}

// ---------- 주문 가져오기: 결제일시 from ≤ t < to ----------
async function orders(env, q) {
  const from = new Date(q.get('from')), to = new Date(q.get('to'));
  if (isNaN(from) || isNaN(to) || to <= from) throw fail(400, 'range', '기간이 맞지 않아요');
  const day = d => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);   // 한국 날짜
  const token = await accessToken(env), out = [];
  const one = q.has('offset'), lim = one ? Math.min(500, Math.max(50, Number(q.get('limit')) || 200)) : 1000, lite = q.get('lite') === '1';
  for (let offset = one ? Math.max(0, Number(q.get('offset')) || 0) : 0; offset <= 15000; offset += lim) {
    const u = new URL(base(env) + '/admin/orders');
    u.searchParams.set('date_type', 'pay_date'); u.searchParams.set('start_date', day(from)); u.searchParams.set('end_date', day(to));
    u.searchParams.set('embed', lite ? 'items' : 'items,receivers,buyer'); u.searchParams.set('limit', String(lim)); u.searchParams.set('offset', String(offset));
    const r = await fetch(u, { headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'X-Cafe24-Api-Version': API_VERSION } });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw fail(r.status, 'cafe24', '카페24에서 주문을 가져오지 못했어요: ' + ((d.error && d.error.message) || r.status));
    const list = d.orders || [];
    list.forEach(o => {
      if (o.paid !== 'T' || o.canceled === 'T' || !o.payment_date) return;
      const t = kst(o.payment_date); if (t < from || t >= to) return;
      const rc = (o.receivers || [])[0] || {}, by = o.buyer || {};
      out.push({
        order_id: o.order_id, order_date: o.order_date, payment_date: o.payment_date,
        payment_method: o.payment_method || [], payment_method_name: o.payment_method_name || [], order_place_id: o.order_place_id || '', market_id: o.market_id || '', order_place_name: o.order_place_name || '',
        buyer: { name: by.name || '', phone: by.phone || '', cellphone: by.cellphone || '', zipcode: by.buyer_zipcode || '', address1: by.buyer_address1 || '', address2: by.buyer_address2 || '' },
        receiver: { name: rc.name || '', phone: rc.phone || '', cellphone: rc.cellphone || '', virtual_phone_no: rc.virtual_phone_no || '', zipcode: rc.zipcode || '', address1: rc.address1 || '', address2: rc.address2 || '', shipping_message: rc.shipping_message || '' },
        items: (o.items || []).filter(i => !/^[CR]/.test(i.order_status || '')).map(i => ({ order_item_code: i.order_item_code, product_name: i.product_name, custom_variant_code: i.custom_variant_code || '', option_value: i.option_value || '', additional_option_value: i.additional_option_value || '', quantity: Number(i.quantity) || 0, product_price: Number(i.product_price) || 0, option_price: Number(i.option_price) || 0, order_status: i.order_status || '' }))
      });
    });
    if (one) return { orders: out, count: out.length, next: list.length < lim || offset + lim > 15000 ? null : offset + lim };
    if (list.length < lim) break;
  }
  return { orders: out, count: out.length, from: from.toISOString(), to: to.toISOString() };
}

// ---------- 고객 관리: 주문을 고객별로 묶을 수 있게 (고객 번호는 해시 · 이름은 관리자 화면 표시용 · 연락처 · 상세 주소는 안 보내요) ----------
async function h16(t) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('herb5-crm|' + t)); return [...new Uint8Array(b)].slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join(''); }
const crmNorm = t => String(t || '').replace(/\s+/g, '').replace(/[()\-,.]/g, '').toLowerCase();
const SIDO = { '서울특별시': '서울', '부산광역시': '부산', '대구광역시': '대구', '인천광역시': '인천', '광주광역시': '광주', '대전광역시': '대전', '울산광역시': '울산', '세종특별자치시': '세종', '경기도': '경기', '강원도': '강원', '강원특별자치도': '강원', '충청북도': '충북', '충청남도': '충남', '전라북도': '전북', '전북특별자치도': '전북', '전라남도': '전남', '경상북도': '경북', '경상남도': '경남', '제주특별자치도': '제주' };
function crmRegion(a) { const t = String(a || '').trim().split(/\s+/); if (!t[0]) return ''; const s = SIDO[t[0]] || t[0].replace(/(특별시|광역시|특별자치시|특별자치도|도)$/, ''); return s === '세종' ? '세종' : (s + ' ' + (t[1] || '')).trim(); }
async function crm(env, q) {
  const from = new Date(q.get('from')), to = new Date(q.get('to'));
  if (isNaN(from) || isNaN(to) || to <= from) throw fail(400, 'range', '기간이 맞지 않아요');
  const day = d => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
  const token = await accessToken(env), lim = 200, offset = Math.max(0, Number(q.get('offset')) || 0), out = [];
  const u = new URL(base(env) + '/admin/orders');
  u.searchParams.set('date_type', 'pay_date'); u.searchParams.set('start_date', day(from)); u.searchParams.set('end_date', day(to));
  u.searchParams.set('embed', 'items,receivers,buyer'); u.searchParams.set('limit', String(lim)); u.searchParams.set('offset', String(offset));
  const r = await fetch(u, { headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'X-Cafe24-Api-Version': API_VERSION } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw fail(r.status, 'cafe24', '카페24에서 주문을 가져오지 못했어요: ' + ((d.error && d.error.message) || r.status));
  const list = d.orders || [], cx = [];
  const ip = i => (Number(i.product_price) || 0) + (Number(i.option_price) || 0), nn = v => Number(v) || 0;
  for (const o of list) {
    if (o.paid !== 'T' || !o.payment_date) continue;
    const t = kst(o.payment_date); if (t < from || t >= to) continue;
    // 분석용 (사용자 요청 2026-12-02): 결제 수단 · 취소 · 반품된 품목 · 1개 가격 · 할인 · 손님이 낸 배송비 (손님 정보 없음)
    const pm = [].concat(o.payment_method_name || o.payment_method || []).filter(Boolean).join('+'), mk = { market_id: o.market_id || '', order_place_id: o.order_place_id || '', order_place_name: o.order_place_name || '' };
    const cxL = (o.items || []).filter(i => o.canceled === 'T' || /^[CR]/.test(i.order_status || '')).map(i => [i.product_name || '', i.option_value || '', nn(i.quantity), ip(i), /^R/.test(i.order_status || '') ? 'R' : 'C']);
    if (o.canceled === 'T') { if (cxL.length) cx.push(Object.assign({ i: o.order_id, d: day(t), pm, cx: cxL }, mk)); continue; }
    const rc = (o.receivers || [])[0] || {}, by = o.buyer || {};
    const its = (o.items || []).filter(i => !/^[CRE]/.test(i.order_status || ''));   // E = 교환으로 바뀐 원래 품목 (새로 보낸 품목은 따로 있어요)
    if (!its.length) { if (cxL.length) cx.push(Object.assign({ i: o.order_id, d: day(t), pm, cx: cxL }, mk)); continue; }
    const A = o.actual_order_amount || {}, sh = nn(A.shipping_fee != null ? A.shipping_fee : o.shipping_fee), pay = nn(A.payment_amount != null ? A.payment_amount : o.payment_amount),
      lst = its.reduce((s, i) => s + ip(i) * nn(i.quantity), 0), dcI = its.reduce((s, i) => s + nn(i.additional_discount_price) + nn(i.coupon_discount_price) + nn(i.app_item_discount_amount), 0),
      dc = Math.max(0, Math.round(cxL.length || !pay ? dcI : Math.max(dcI, lst + sh - pay)));
    const mem = String(o.member_id || '').trim();
    const cid = mem ? 'm' + await h16('m|' + mem) : 'g' + await h16(crmNorm(rc.address1) + '|' + crmNorm(rc.name || by.name));
    const ph = String(rc.cellphone || rc.phone || '').replace(/\D/g, '');
    const bn = String(by.name || '').trim(), rn = String(rc.name || '').trim();
    const ah = rc.address1 ? 'a' + await h16('a|' + crmNorm(rc.address1) + '|' + crmNorm(rc.address2)) : '';   // 주소 번호(해시): 주문자 · 받는 분이 달라도 같은 주소면 한 손님으로 묶어요 (주소는 안 보내요)
    out.push({ i: o.order_id, d: day(t), c: cid, ah, nm: bn || rn, rn: rn && rn !== bn ? rn : '', market_id: o.market_id || '', order_place_id: o.order_place_id || '', order_place_name: o.order_place_name || '', r: crmRegion(rc.address1), l4: ph.length >= 8 && !/^050/.test(ph) ? ph.slice(-4) : '',
      a: lst, pm, sh, pay, dc, cx: cxL.length ? cxL : undefined, raw: q.get('dbg') ? { A: o.actual_order_amount || null, it: its.map(i => ({ pp: i.product_price, op: i.option_price, q: i.quantity, adc: i.additional_discount_price, cdc: i.coupon_discount_price, appdc: i.app_item_discount_amount, pay: i.payment_amount, opt: i.option_value, st: i.order_status })) } : undefined,
      it: its.map(i => [i.product_name || '', i.option_value || '', nn(i.quantity), ip(i)]) });
  }
  return { orders: out, cx, ver: 4, next: list.length < lim || offset + lim > 15000 ? null : offset + lim };   // ver 4 = 교환 품목 빼기 (사이트가 예전 달 자료를 한 번 새로 받아요)
}
// 고객 카드에서 [이름 · 연락처 보기]를 누를 때만: 그 주문의 주문자 · 수령인을 보여주고 어디에도 저장하지 않아요
// ---------- 개선 메모 (홈 화면 고정 칸): 직원이 적은 불편한 점 · 바라는 점. KV 'fb'에 모아 둬요 ----------
const FB_ST = { new: '새 메모', seen: '확인함', done: '반영함' };
// 허브아이 메모는 KV 'fb', 허브다섯메 메모는 KV 'fbfarm'에 따로 모아요 (번호도 따로 세요)
const fbKey = site => site === 'farm' ? 'fbfarm' : 'fb';
const fbGet = async (env, site) => JSON.parse((await env.TOKENS.get(fbKey(site))) || '[]');
const fbPut = (env, site, L) => env.TOKENS.put(fbKey(site), JSON.stringify(L));
const fbKst = iso => new Date(new Date(iso).getTime() + 9 * 3600e3).toISOString().replace('T', ' ').slice(0, 16);
async function fbAdd(env, body, who, site) {
  const text = String((body && body.text) || '').trim().slice(0, 1000); if (!text) throw fail(400, 'empty', '메모를 적어 주세요');
  const L = await fbGet(env, site), no = L.reduce((m, x) => Math.max(m, x.no || 0), 0) + 1;
  L.push({ id: 'f' + Date.now().toString(36), no, text, by: who.email.split('@')[0], at: new Date().toISOString(), st: 'new', voice: !!(body && body.voice) });
  await fbPut(env, site, L.slice(-500)); return { ok: true, no, list: L.slice(-500) };
}
async function fbList(env, site) { return { list: await fbGet(env, site), site }; }   // site: 새 중계 서버인지 사이트가 확인해요
async function fbCm(env, body, who, site) {
  const t = String((body && body.text) || '').trim().slice(0, 1000); if (!t) throw fail(400, 'empty', '의견을 적어 주세요');
  const L = await fbGet(env, site), x = L.find(v => v.id === (body && body.id)); if (!x) throw fail(404, 'none', '메모를 찾지 못했어요');
  x.cm = (x.cm || []).concat([{ by: who.email.split('@')[0], at: new Date().toISOString(), t, voice: !!(body && body.voice) }]).slice(-50); x.cmNew = true;
  await fbPut(env, site, L); return { ok: true, list: L };
}
async function fbDel(env, body, who, site) {
  const L = await fbGet(env, site), i = L.findIndex(v => v.id === (body && body.id)); if (i < 0) throw fail(404, 'none', '메모를 찾지 못했어요');
  if (who.role !== 'admin' && L[i].by !== who.email.split('@')[0]) throw fail(403, 'own', '내가 쓴 메모만 지울 수 있어요');
  L.splice(i, 1); await fbPut(env, site, L); return { ok: true, list: L };
}
async function fbSt(env, body, site) {
  const L = await fbGet(env, site), x = L.find(v => v.id === (body && body.id)); if (!x) throw fail(404, 'none', '메모를 찾지 못했어요');
  if (!FB_ST[body.st]) throw fail(400, 'st', '상태가 맞지 않아요'); x.st = body.st; x.stAt = new Date().toISOString();
  await fbPut(env, site, L); return { ok: true, list: L };
}
async function fbLink(env, url, renew) {
  let k = await env.TOKENS.get('fbkey');
  if (!k || renew) { const b = new Uint8Array(18); crypto.getRandomValues(b); k = [...b].map(x => x.toString(16).padStart(2, '0')).join(''); await env.TOKENS.put('fbkey', k); }
  return { url: url.origin + '/fb/read?k=' + k };
}
async function fbRead(env, k) {
  const key = await env.TOKENS.get('fbkey'), head = { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
  if (!key || !k || k !== key) return new Response('주소가 맞지 않아요', { status: 403, headers: head });
  const one = x => `#${x.no} [${FB_ST[x.st] || x.st}] ${fbKst(x.at)} · ${x.by}${x.voice ? ' · 음성' : ''}\n${x.text}\n` + (x.cm || []).map(c => `  └ 이어서 의견 · ${fbKst(c.at)} · ${c.by}${c.voice ? ' · 음성' : ''}\n    ${c.t}\n`).join('');
  const L = (await fbGet(env, 'hi')).slice().reverse(), n = L.filter(x => x.st === 'new').length, F = (await fbGet(env, 'farm')).slice().reverse();
  const txt = `허브아이 사이트 개선 메모 · 총 ${L.length}건 · 새 메모 ${n}건 · ${fbKst(new Date().toISOString())} 기준 (한국 시간)\n\n` + L.map(one).join('\n') +
    `\n\n==================== 허브다섯메 사이트 개선 메모 · 총 ${F.length}건 (번호는 허브아이와 따로 세요 · 처리 내용은 fb_notes_farm.json) ====================\n\n` + (F.length ? F.map(one).join('\n') : '아직 메모가 없어요\n');
  return new Response(txt, { headers: head });
}

// ---------- 택배 사고: 송장번호로 카페24 주문 찾기 (받는 분 · 주문자 이름 · 전화 · 주소는 돌려주지 않아요) ----------
const OST_NAME = { N00: '입금전', N10: '상품준비중', N20: '배송준비중', N21: '배송대기', N22: '배송보류', N30: '배송중', N40: '배송완료', N50: '구매확정' };
async function byTrack(env, q) {
  const no = String(q.get('no') || '').replace(/[^0-9A-Za-z]/g, ''); if (no.length < 8) throw fail(400, 'track', '송장번호를 확인해 주세요');
  const days = Math.min(90, Math.max(7, Number(q.get('days')) || 45)), day = d => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
  const token = await accessToken(env), to = new Date(Date.now() + 864e5), from = new Date(Date.now() - days * 864e5), lim = 1000;
  const num = v => (v === undefined || v === null || v === '' || isNaN(Number(v))) ? null : Number(v);
  for (let offset = 0, n = 0; offset <= 15000 && n < 30; offset += lim, n++) {
    const u = new URL(base(env) + '/admin/orders');
    u.searchParams.set('date_type', 'pay_date'); u.searchParams.set('start_date', day(from)); u.searchParams.set('end_date', day(to));
    u.searchParams.set('embed', 'items'); u.searchParams.set('limit', String(lim)); u.searchParams.set('offset', String(offset));
    const r = await fetch(u, { headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'X-Cafe24-Api-Version': API_VERSION } });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw fail(r.status, 'cafe24', '카페24에서 주문을 가져오지 못했어요: ' + ((d.error && d.error.message) || r.status));
    const list = d.orders || [];
    const o = list.find(x => (x.items || []).some(i => String(i.tracking_no || '').replace(/[^0-9A-Za-z]/g, '') === no));
    if (o) {
      const a = o.actual_order_amount || o.initial_order_amount || {}, items = (o.items || []).map(i => ({
        product_name: i.product_name || '', option_value: i.option_value || '', quantity: Number(i.quantity) || 0, product_price: Number(i.product_price) || 0, option_price: Number(i.option_price) || 0,
        order_status: i.order_status || '', status_name: OST_NAME[i.order_status] || (/^C/.test(i.order_status || '') ? '취소' : /^R/.test(i.order_status || '') ? '반품' : /^E/.test(i.order_status || '') ? '교환' : (i.order_status || '')),
        tracking_no: i.tracking_no || '', shipping_company_name: i.shipping_company_name || '', order_item_code: i.order_item_code || '', hit: String(i.tracking_no || '').replace(/[^0-9A-Za-z]/g, '') === no }));
      const price = num(a.order_price_amount) ?? items.reduce((t, i) => t + (i.product_price + i.option_price) * i.quantity, 0), ship = num(a.shipping_fee) ?? num(o.shipping_fee), pay = num(o.payment_amount) ?? num(a.payment_amount);
      return { found: true, order: { order_id: o.order_id, order_date: o.order_date || '', payment_date: o.payment_date || '', order_place_name: o.order_place_name || '', market_id: o.market_id || '',
        payment_method_name: o.payment_method_name || [], price, shipping_fee: ship, payment: pay, discount: price !== null && pay !== null ? Math.max(0, price + (ship || 0) - pay) : null, items } };
    }
    if (list.length < lim) break;
  }
  return { found: false, days };
}
async function claimOrd(env, q) {
  const id = String(q.get('order_id') || '').replace(/[^0-9A-Za-z\-]/g, ''), code = String(q.get('item') || ''); if (!id) throw fail(400, 'order', '주문번호가 없어요');
  const token = await accessToken(env), num = v => (v === undefined || v === null || v === '' || isNaN(Number(v))) ? null : Number(v);
  const d = await c24get(env, token, '/admin/orders/' + id, { embed: 'items,buyer' }, '주문(Order) 읽기'), o = d.order || {};
  const a = o.actual_order_amount || o.initial_order_amount || {}, by = o.buyer || {};
  const items = (o.items || []).map(i => ({ order_item_code: i.order_item_code || '', shipping_code: i.shipping_code || '', product_name: i.product_name || '', option_value: i.option_value || '', quantity: Number(i.quantity) || 0,
    product_price: Number(i.product_price) || 0, option_price: Number(i.option_price) || 0, order_status: i.order_status || '', status_text: i.order_status_additional_info || '', claim_by: i.claim_type || '',
    tracking_no: i.tracking_no || '', shipping_company_name: i.shipping_company_name || '', hit: !!code && i.order_item_code === code }));
  const price = num(a.order_price_amount) ?? items.reduce((t, i) => t + (i.product_price + i.option_price) * i.quantity, 0), ship = num(a.shipping_fee) ?? num(o.shipping_fee), pay = num(o.payment_amount) ?? num(a.payment_amount);
  return { order: { order_id: o.order_id || id, order_date: o.order_date || '', payment_date: o.payment_date || '', order_place_name: o.order_place_name || '', market_id: o.market_id || '',
    payment_method_name: o.payment_method_name || [], payer: o.billing_name || by.name || '', price, shipping_fee: ship, payment: pay, discount: price !== null && pay !== null ? Math.max(0, price + (ship || 0) - pay) : null, items } };
}
async function whoIs(env, q) {
  const id = String(q.get('order_id') || '').replace(/[^0-9A-Za-z\-]/g, ''); if (!id) throw fail(400, 'order', '주문번호가 없어요');
  const token = await accessToken(env);
  const r = await fetch(base(env) + '/admin/orders/' + id + '?embed=receivers,buyer', { headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'X-Cafe24-Api-Version': API_VERSION } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw fail(r.status, 'cafe24', '카페24에서 주문을 찾지 못했어요');
  const o = d.order || {}, rc = (o.receivers || [])[0] || {}, by = o.buyer || {};
  return { buyer: by.name || '', receiver: rc.name || '', phone: rc.cellphone || rc.phone || by.cellphone || '', address: [rc.address1, rc.address2].filter(Boolean).join(' '), member: o.member_id || '' };
}

// ---------- 송장번호 등록: 100건씩 묶어서 보내고, 묶음이 실패하면 한 건씩 다시 보내서 어느 주문이 문제인지 알려 줘요 ----------
async function shipments(env, body, who) {
  const list = Array.isArray(body && body.items) ? body.items : [], status = body && body.status === 'standby' ? 'standby' : 'shipping';
  if (!list.length) throw fail(400, 'empty', '등록할 송장이 없어요');
  if (list.length > 2000) throw fail(400, 'too_many', '한 번에 2000건까지만 등록할 수 있어요');
  const token = await accessToken(env), ok = [], bad = [], carrier = await carrierOf(env, token, list[0] && list[0].shipping_company_code);
  const reqOf = x => { const r = { order_id: String(x.order_id), tracking_no: String(x.tracking_no).replace(/[^0-9A-Za-z]/g, ''), shipping_company_code: carrier.code, carrier_id: carrier.id, status };
    if (Array.isArray(x.order_item_code) && x.order_item_code.length) r.order_item_code = x.order_item_code.map(String); return r; };
  const send = async reqs => {
    const r = await fetch(base(env) + '/admin/shipments', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'X-Cafe24-Api-Version': API_VERSION }, body: JSON.stringify({ shop_no: 1, requests: reqs }) });
    const d = await r.json().catch(() => ({})); return { okr: r.ok, status: r.status, d };
  };
  const msgOf = d => (d && d.error && (d.error.message || d.error.code)) || '';
  for (let i = 0; i < list.length; i += 100) {
    const chunk = list.slice(i, i + 100).map(reqOf), r = await send(chunk);
    if (r.okr) { chunk.forEach(x => ok.push(x.order_id)); continue; }
    if (r.status === 401 || r.status === 403) throw fail(r.status, 'cafe24', '카페24가 송장 등록을 거절했어요: ' + (msgOf(r.d) || r.status) + ' (앱 권한에 주문 쓰기가 있는지 확인해 주세요)');
    for (const x of chunk) {   // 묶음 실패 → 한 건씩
      const one = await send([x]);
      if (one.okr) ok.push(x.order_id); else bad.push({ order_id: x.order_id, tracking_no: x.tracking_no, message: msgOf(one.d) || ('오류 ' + one.status) });
      await new Promise(res => setTimeout(res, 60));
    }
  }
  return { ok: ok.length, fail: bad, status, by: who.email };
}

// 사이트에 넣는 [배송 업체 번호](카페24 엑셀 일괄배송 화면의 6, 4 같은 번호 = carrier_id)를
// API가 원하는 배송업체 코드(0006 같은 4자리)로 바꿔요. 쇼핑몰 배송사 목록을 읽어서 맞춰요.
async function carrierOf(env, token, raw) {
  const v = String(raw || '').trim(); if (!v) throw fail(400, 'carrier', '배송 업체 번호를 넣어 주세요');
  const cacheKey = 'carriers', cached = JSON.parse((await env.TOKENS.get(cacheKey)) || 'null');
  let list = cached && Date.now() - cached.at < 864e5 ? cached.list : null;
  if (!list) {
    const r = await fetch(base(env) + '/admin/carriers', { headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'X-Cafe24-Api-Version': API_VERSION } });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401 || r.status === 403) throw fail(403, 'scope_shipping', '카페24 앱에 [배송 읽기] 권한이 필요해요. 개발자센터에서 권한을 추가하고, 사이트에서 [카페24 연결]을 다시 눌러 주세요');
    if (!r.ok) throw fail(r.status, 'cafe24', '카페24 배송사 목록을 읽지 못했어요: ' + ((d.error && d.error.message) || r.status));
    list = (d.carriers || []).map(c => ({ id: Number(c.carrier_id), code: String(c.shipping_carrier_code || ''), name: c.shipping_carrier || '' }));
    await env.TOKENS.put(cacheKey, JSON.stringify({ at: Date.now(), list }));
  }
  const n = Number(v), hit = list.find(c => c.id === n && !/^0\d{3}$/.test(v)) || list.find(c => c.code === v) || list.find(c => c.id === n);
  if (!hit) throw fail(400, 'carrier', '배송 업체 번호 ' + v + '번을 쇼핑몰 배송사 목록에서 찾지 못했어요. 있는 번호: ' + list.map(c => c.id + '(' + c.name + ')').join(', '));
  return hit;
}

// ---------- 취소 · 반품 · 교환: 신청일이 그날인 주문의 해당 품목 ----------
async function claims(env, q) {
  const day = String(q.get('day') || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw fail(400, 'day', '날짜가 맞지 않아요');
  const token = await accessToken(env), out = [];
  const T = [['cancel', 'cancel_request_date', 'C', 'cancellation'], ['return', 'return_request_date', 'R', 'return'], ['exchange', 'exchange_request_date', 'E', 'exchange']];
  const pick = (o, ks) => { for (const k of ks) if (o && o[k] != null && String(o[k]).trim()) return String(o[k]).trim(); return ''; };
  const RK = ['claim_reason', 'reason', 'claim_reason_type_text', 'claim_reason_type', 'cancel_reason', 'return_reason', 'exchange_reason'];
  for (const [type, dt, pre, emb] of T) {
    for (let offset = 0; offset <= 15000; offset += 500) {
      const u = new URL(base(env) + '/admin/orders');
      u.searchParams.set('date_type', dt); u.searchParams.set('start_date', day); u.searchParams.set('end_date', day);
      u.searchParams.set('embed', 'items,' + emb); u.searchParams.set('limit', '500'); u.searchParams.set('offset', String(offset));
      const r = await fetch(u, { headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'X-Cafe24-Api-Version': API_VERSION } });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw fail(r.status, 'cafe24', '카페24에서 취소·반품·교환을 가져오지 못했어요: ' + ((d.error && d.error.message) || r.status));
      const list = d.orders || [];
      list.forEach(o => {
        const cl = [].concat(o[emb] || []), creason = cl.map(c => pick(c, RK)).find(Boolean) || '';
        const allI = o.items || [];
        allI.filter(i => String(i.order_status || '').startsWith(pre) || String(i.claim_type || '').toUpperCase().startsWith(pre)).forEach(i => {
          const ci = cl.find(c => [].concat(c.items || []).some(x => x.order_item_code === i.order_item_code)) || {};
          out.push({ type, day, order_id: o.order_id, order_item_code: i.order_item_code, product_name: i.product_name, option_value: i.option_value || '', quantity: Number(i.claim_quantity || i.quantity) || 0,
            status: i.order_status || '', tracking_no: i.tracking_no || '', shipping_company_name: i.shipping_company_name || '', item_no: allI.indexOf(i) + 1, item_count: allI.length, reason: pick(i, RK) || pick(ci, RK) || creason, market_id: o.market_id || '', order_place_id: o.order_place_id || '', order_place_name: o.order_place_name || '' });
        });
      });
      if (list.length < 500) break;
    }
  }
  return { day, claims: out };
}

// ---------- 주문 처리 현황: 상태별 주문 수만 (개인정보 없음) · 9분 동안 같은 값을 나눠 써요 (KV 쓰기 하루 160번 이하) ----------
const OST = [['N00', '입금전'], ['N10', '상품준비중'], ['N22', '배송보류중'], ['N20', '배송준비중'], ['N21', '배송대기'], ['N30', '배송중']];
let ostMem = null;
async function ostatus(env, fresh) {
  const ok = h => h && Date.now() - h.t < (fresh ? 60e3 : 540e3);
  if (ok(ostMem)) return ostMem;
  const hit = JSON.parse((await env.TOKENS.get('ost')) || 'null'); if (ok(hit)) { ostMem = hit; return hit; }
  const token = await accessToken(env), day = ms => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10), now = Date.now();
  const params = { start_date: day(now - 89 * 864e5), end_date: day(now), date_type: 'order_date' };
  const counts = {};
  await Promise.all(OST.map(async ([code]) => { const d = await c24get(env, token, '/admin/orders/count', Object.assign({ order_status: code }, params), '주문(Order) 읽기'); counts[code] = Number(d.count) || 0; }));
  const out = { t: now, at: new Date(now).toISOString(), from: params.start_date, counts, labels: Object.fromEntries(OST) };
  ostMem = out; await env.TOKENS.put('ost', JSON.stringify(out), { expirationTtl: 3600 }).catch(() => {});
  return out;
}

// 홈 주문 조회: 기간(주문일, 한국 날짜) 안에서 상태별 주문 수. 배송완료(N40)와 취소 · 반품 · 교환(요청일 기준)도 같이 세요. 요청 10번
const OST_ALL = [['N00', '입금전'], ['N10', '상품준비중'], ['N22', '배송보류중'], ['N20', '배송준비중'], ['N21', '배송대기'], ['N30', '배송중'], ['N40', '배송완료']];
function oRange(q) { const ok = v => /^\d{4}-\d{2}-\d{2}$/.test(v || ''), today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  let a = ok(q.get('from')) ? q.get('from') : '', b = ok(q.get('to')) ? q.get('to') : today; if (!a) a = new Date(new Date(b + 'T00:00:00Z').getTime() - 89 * 864e5).toISOString().slice(0, 10);
  if (a > b) [a, b] = [b, a]; if ((new Date(b) - new Date(a)) / 864e5 > 366) throw fail(400, 'range', '기간은 1년까지만 볼 수 있어요'); return [a, b]; }
async function oCount(env, q) {
  const [from, to] = oRange(q), token = await accessToken(env), counts = {};
  await Promise.all(OST_ALL.concat([['ALL', '전체']]).map(async ([code]) => { const d = await c24get(env, token, '/admin/orders/count', Object.assign(code === 'ALL' ? {} : { order_status: code }, { start_date: from, end_date: to, date_type: 'order_date' }), '주문(Order) 읽기'); counts[code] = Number(d.count) || 0; }));
  await Promise.all([['cancel', 'cancel_request_date'], ['return', 'return_request_date'], ['exchange', 'exchange_request_date']].map(async ([k, dt]) => {
    try { const d = await c24get(env, token, '/admin/orders/count', { start_date: from, end_date: to, date_type: dt }, '주문(Order) 읽기'); counts[k] = Number(d.count) || 0; } catch (e) { counts[k] = null; } }));
  return { from, to, at: new Date().toISOString(), counts };
}
async function oList(env, q) {
  const code = String(q.get('code') || ''); if (!['N21', 'N30', 'N40', 'ALL'].includes(code)) throw fail(400, 'code', '주문 상태 코드가 맞지 않아요');
  const [from, to] = oRange(q), token = await accessToken(env), out = []; let more = false;
  // 전체 주문 조회 검색: 날짜를 안 골라도 최근 3개월에서 주문번호 · 주문자 · 받는 분 이름으로 찾아요
  const kw = String(q.get('q') || '').trim().slice(0, 30), seen = new Set();
  const finds = !kw ? [{}] : /^\d{8}-\d{7}$/.test(kw) ? [{ order_id: kw }] : [{ buyer_name: kw }, { receiver_name: kw }];
  for (const f of finds) for (let offset = 0; offset < (kw ? 500 : 1000); offset += 250) {
    const d = await c24get(env, token, '/admin/orders', Object.assign({ start_date: from, end_date: to, date_type: 'order_date', embed: 'items,receivers,buyer', limit: 250, offset }, code === 'ALL' ? {} : { order_status: code }, f), '주문(Order) 읽기');
    const L = d.orders || [];
    L.forEach(o => { if (seen.has(o.order_id)) return; seen.add(o.order_id); const rc = (o.receivers || [])[0] || {}, by = o.buyer || {};
      const items = (o.items || []).filter(i => code === 'ALL' || (i.order_status || '') === code).map(i => ({ order_item_code: i.order_item_code, order_status: i.order_status || '', product_price: Number(i.product_price) || 0, option_price: Number(i.option_price) || 0, product_name: i.product_name, option_value: i.option_value || '', quantity: Number(i.quantity) || 0, product_code: i.product_code || '',
        tracking_no: i.tracking_no || '', shipping_company_name: i.shipping_company_name || '', shipping_code: i.shipping_code || '', shipped_date: i.shipped_date || '', delivered_date: i.delivered_date || '', tracking_no_updated_date: i.tracking_no_updated_date || '' }));
      if (!items.length) return;
      out.push({ order_id: o.order_id, order_date: o.order_date, payment_amount: o.payment_amount || (o.actual_order_amount && o.actual_order_amount.payment_amount) || '', order_place_id: o.order_place_id || '', market_id: o.market_id || '', order_place_name: o.order_place_name || '', member_id: o.member_id ? 1 : 0,
        buyer: { name: by.name || '' }, receiver: { name: rc.name || '', phone: rc.phone || '', cellphone: rc.cellphone || '', virtual_phone_no: rc.virtual_phone_no || '', zipcode: rc.zipcode || '', address1: rc.address1 || '', address2: rc.address2 || '', shipping_message: rc.shipping_message || '' }, items }); });
    if (L.length < 250) break; if (offset + 250 >= (kw ? 500 : 1000)) more = true;
  }
  out.sort((a, b) => String(b.order_date).localeCompare(String(a.order_date)));
  return { code, from, to, q: kw, at: new Date().toISOString(), orders: out, more };
}

// 들어온 주문과 맞춰 보기: 그 상태(예: 배송준비중)인 주문 번호 · 결제 시각 · 주문 경로만 보내요
async function ostIds(env, code) {
  code = String(code || 'N20'); if (!OST.some(([c]) => c === code)) throw fail(400, 'code', '주문 상태 코드가 맞지 않아요');
  const token = await accessToken(env), day = ms => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10), now = Date.now(), out = [];
  for (let offset = 0; offset < 3000; offset += 500) {
    const d = await c24get(env, token, '/admin/orders', { start_date: day(now - 89 * 864e5), end_date: day(now), date_type: 'order_date', order_status: code, limit: 500, offset }, '주문(Order) 읽기');
    const L = d.orders || []; L.forEach(o => out.push({ i: o.order_id, p: o.payment_date || '', pl: o.order_place_id || '' })); if (L.length < 500) break;
  }
  return { code, at: new Date(now).toISOString(), list: out };
}

async function ostOrders(env, code) {
  code = String(code || 'N20'); if (!OST.some(([c]) => c === code)) throw fail(400, 'code', '주문 상태 코드가 맞지 않아요');
  const token = await accessToken(env), day = ms => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10), now = Date.now(), out = [];
  for (let offset = 0; offset < 2000; offset += 200) {
    const d = await c24get(env, token, '/admin/orders', { start_date: day(now - 89 * 864e5), end_date: day(now), date_type: 'order_date', order_status: code, embed: 'items,receivers,buyer', limit: 200, offset }, '주문(Order) 읽기');
    const L = d.orders || [];
    L.forEach(o => { if (o.canceled === 'T') return; const rc = (o.receivers || [])[0] || {}, by = o.buyer || {};
      const items = (o.items || []).filter(i => (i.order_status || '') === code).map(i => ({ order_item_code: i.order_item_code, product_name: i.product_name, option_value: i.option_value || '', additional_option_value: i.additional_option_value || '', quantity: Number(i.quantity) || 0, product_price: Number(i.product_price) || 0, option_price: Number(i.option_price) || 0 }));
      if (!items.length) return;
      out.push({ order_id: o.order_id, order_date: o.order_date, payment_date: o.payment_date, payment_method: o.payment_method || [], payment_amount: o.payment_amount || (o.actual_order_amount && o.actual_order_amount.payment_amount) || '', payer_name: code === 'N00' ? (o.payer_name || '') : '', order_place_id: o.order_place_id || '', market_id: o.market_id || '', order_place_name: o.order_place_name || '',
        buyer: { name: by.name || '' }, receiver: { name: rc.name || '', phone: rc.phone || '', cellphone: rc.cellphone || '', virtual_phone_no: rc.virtual_phone_no || '', zipcode: rc.zipcode || '', address1: rc.address1 || '', address2: rc.address2 || '', shipping_message: rc.shipping_message || '' }, items }); });
    if (L.length < 200) break;
  }
  return { code, at: new Date(now).toISOString(), orders: out, count: out.length };
}

// ---------- 상품 후기: 후기 게시판 글 + 상품 이름 (작성자 이름·이메일은 보내지 않아요) ----------
async function c24get(env, token, path, params, need) {
  const u = new URL(base(env) + path); Object.entries(params || {}).forEach(([k, v]) => u.searchParams.set(k, String(v)));
  const r = await fetch(u, { headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'X-Cafe24-Api-Version': API_VERSION } });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 || r.status === 403) throw fail(403, 'scope_review', '카페24 앱에 [' + (need || '게시판 읽기') + '] 권한이 없어요. 개발자센터 → 앱 → 권한에서 ' + (need || '게시판 읽기') + '을 추가하고 저장한 뒤, 사이트에서 [카페24 연결]을 다시 눌러 동의해 주세요 (' + ((d.error && d.error.message) || r.status) + ')');
  if (!r.ok) throw fail(r.status, 'cafe24', '카페24에서 가져오지 못했어요: ' + ((d.error && d.error.message) || r.status));
  return d;
}
async function reviewBoards(env, token) {
  const c = JSON.parse((await env.TOKENS.get('rboards')) || 'null'); if (c && Date.now() - c.at < 7 * 864e5) return c.list;
  const d = await c24get(env, token, '/admin/boards', {}, '게시판(Community) 읽기');
  let list = (d.boards || []).filter(b => /후기|리뷰|review/i.test(String(b.board_name || '')) || String(b.board_type) === '4' || Number(b.board_no) === 4).map(b => ({ no: Number(b.board_no), name: b.board_name || '' }));
  if (!list.length) list = [{ no: 4, name: '상품 사용후기' }];
  await env.TOKENS.put('rboards', JSON.stringify({ at: Date.now(), list })); return list;
}
async function reviews(env, q) {
  const from = String(q.get('from') || ''), to = String(q.get('to') || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) throw fail(400, 'range', '기간이 맞지 않아요');
  const token = await accessToken(env), boards = await reviewBoards(env, token), out = [];
  for (const b of boards) {
    for (let offset = 0; offset <= 8000; offset += 100) {
      const d = await c24get(env, token, '/admin/boards/' + b.no + '/articles', { start_date: from, end_date: to, limit: 100, offset }, '게시판(Community) 읽기');
      const list = d.articles || [];
      list.forEach(a => { if (Number(a.reply_depth) > 0 || a.deleted === 'T' || a.notice === 'T') return;
        out.push({ id: b.no + ':' + a.article_no, board: b.name, created: a.created_date, product_no: Number(a.product_no) || 0, rating: Number(a.rating) || 0,
          title: String(a.title || '').slice(0, 120), content: String(a.content || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400),
          npay: !!a.naverpay_review_id, photos: (a.attach_file_urls || []).length, order_id: a.order_id || '' }); });
      if (list.length < 100) break;
    }
  }
  const nos = [...new Set(out.map(r => r.product_no).filter(Boolean))], names = {};
  for (let i = 0; i < nos.length; i += 100) {
    const d = await c24get(env, token, '/admin/products', { product_no: nos.slice(i, i + 100).join(','), fields: 'product_no,product_name', limit: 100 }, '상품(Product) 읽기');
    (d.products || []).forEach(p => { names[p.product_no] = p.product_name; });
  }
  out.forEach(r => { r.product_name = names[r.product_no] || ''; });
  return { from, to, reviews: out };
}


// ---------- 시장 비교: NAVER API HUB 데이터랩 (검색어 트렌드 · 쇼핑 인사이트) ----------
// 필요: 변수 NAVER_CLIENT_ID, 비밀 값 NAVER_CLIENT_SECRET (네이버 클라우드 콘솔 → NAVER API HUB → Application → 인증 정보)
const HUB = 'https://naverapihub.apigw.ntruss.com';
const MK_CFG0 = { kw: ['식용꽃', '로즈마리', '애플민트', '허브 모종', '바질'], cat: '50000006' };
const nvOk = env => !!(env.NAVER_CLIENT_ID && env.NAVER_CLIENT_SECRET);
const nvH = env => ({ 'X-NCP-APIGW-API-KEY-ID': env.NAVER_CLIENT_ID, 'X-NCP-APIGW-API-KEY': env.NAVER_CLIENT_SECRET, 'Content-Type': 'application/json' });
const kstDay = (t = Date.now()) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);
async function mkCfg(env) { try { const v = JSON.parse(await env.TOKENS.get('mk:cfg') || 'null'); if (v && Array.isArray(v.kw)) return { kw: v.kw, cat: v.cat || MK_CFG0.cat }; } catch (e) {} return Object.assign({}, MK_CFG0); }
async function mkCfgOut(env) { const c = await mkCfg(env); return Object.assign({ naver: nvOk(env) }, c); }
async function mkSetCfg(env, b) {
  const clean = (a, n, m) => [...new Set((Array.isArray(a) ? a : []).map(x => String(x || '').trim().slice(0, m)).filter(Boolean))].slice(0, n);
  const c = await mkCfg(env); if (b.kw) c.kw = clean(b.kw, 20, 30); if (b.cat !== undefined) c.cat = String(b.cat).replace(/\D/g, '').slice(0, 12) || MK_CFG0.cat;
  await env.TOKENS.put('mk:cfg', JSON.stringify(c));
  return mkCfgOut(env);
}
async function hubPost(env, path, body) {
  const r = await fetch(HUB + path, { method: 'POST', headers: nvH(env), body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw fail(r.status, 'naver', (r.status === 401 || r.status === 403 ? '네이버 키가 맞지 않거나 이 API를 Application에 추가하지 않았어요' : r.status === 429 ? '오늘 조회 한도를 넘었어요' : '네이버 데이터랩 조회에 실패했어요') + ' (' + (d.errorMessage || d.errMsg || (d.error && d.error.message) || r.status) + ')');
  return d;
}
async function mkTrend(env, b) {
  if (!nvOk(env)) throw fail(400, 'naver_key', '네이버 API 키가 아직 없어요');
  const kws = (Array.isArray(b.keywords) ? b.keywords : []).map(x => String(x).trim()).filter(Boolean).slice(0, 5);
  if (!kws.length) return { results: [] };
  const c = await mkCfg(env), src = b.src === 'shop' ? 'shop' : 'search', unit = ['date', 'week', 'month'].includes(b.unit) ? b.unit : 'month';
  const end = /^\d{4}-\d\d-\d\d$/.test(b.end || '') ? b.end : kstDay(), start = /^\d{4}-\d\d-\d\d$/.test(b.start || '') ? b.start : kstDay(Date.now() - 365 * 3 * 864e5);
  const ck = 'mk:t:' + [src, unit, start, end, c.cat, kws.join('|')].join('~');
  const hit = await env.TOKENS.get(ck); if (hit && !b.force) return JSON.parse(hit);
  const d = src === 'shop'
    ? await hubPost(env, '/shopping/v1/category/keywords', { startDate: start, endDate: end, timeUnit: unit, category: c.cat, keyword: kws.map(k => ({ name: k, param: [k] })) })
    : await hubPost(env, '/search-trend/v1/search', { startDate: start, endDate: end, timeUnit: unit, keywordGroups: kws.map(k => ({ groupName: k, keywords: [k] })) });
  const out = { src, unit, start, end, at: new Date().toISOString(), results: (d.results || []).map(x => ({ k: x.title, data: (x.data || []).map(p => [p.period, p.ratio]) })) };
  await env.TOKENS.put(ck, JSON.stringify(out), { expirationTtl: 60 * 60 * 12 });
  return out;
}


// ---------- 배송 휴무: 마감 뒤 주문에 희망배송일(다시 보내는 날) 기록 ----------
// 한 번에 최대 35건만 고쳐요 (무료 요금제의 요청 수 제한) · 남은 건수(left)가 있으면 사이트가 다시 불러요
async function wish(env, b) {
  const date = String(b && b.date || ''), from = new Date(b && b.from), to = new Date(b && b.to);
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) throw fail(400, 'date', '기록할 날짜가 올바르지 않아요');
  if (isNaN(from) || isNaN(to) || to <= from || to - from > 31 * 864e5) throw fail(400, 'range', '주문 기간이 올바르지 않아요');
  const day = d => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10), token = await accessToken(env);
  const H = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'X-Cafe24-Api-Version': API_VERSION };
  const todo = []; let seen = 0, already = 0;
  for (let offset = 0; offset <= 5000; offset += 500) {
    const u = new URL(base(env) + '/admin/orders');
    u.searchParams.set('date_type', 'pay_date'); u.searchParams.set('start_date', day(from)); u.searchParams.set('end_date', day(to));
    u.searchParams.set('embed', 'receivers'); u.searchParams.set('limit', '500'); u.searchParams.set('offset', String(offset));
    const r = await fetch(u, { headers: H }), d = await r.json().catch(() => ({}));
    if (!r.ok) throw fail(r.status, 'cafe24', '카페24에서 주문을 가져오지 못했어요: ' + ((d.error && d.error.message) || r.status));
    const list = d.orders || [];
    list.forEach(o => { if (o.paid !== 'T' || o.canceled === 'T' || !o.payment_date) return; const t = kst(o.payment_date); if (t < from || t >= to) return;
      (o.receivers || []).forEach(rc => { if (!rc.shipping_code) return; seen++; if (String(rc.wished_delivery_date || '').slice(0, 10) === date) { already++; return; } todo.push({ order_id: o.order_id, code: rc.shipping_code }); }); });
    if (list.length < 500) break;
  }
  const ok = [], bad = [], max = 35;
  for (const x of todo.slice(0, max)) {
    const r = await fetch(base(env) + '/admin/orders/' + encodeURIComponent(x.order_id) + '/receivers/' + encodeURIComponent(x.code), { method: 'PUT', headers: H, body: JSON.stringify({ shop_no: 1, request: { wished_delivery_date: date } }) });
    const d = await r.json().catch(() => ({}));
    if (r.ok) ok.push(x.order_id);
    else { if (r.status === 401 || r.status === 403) throw fail(r.status, 'cafe24', '카페24가 주문 수정을 거절했어요: ' + ((d.error && d.error.message) || r.status) + ' (앱 권한에 주문 쓰기가 있는지 확인해 주세요)'); bad.push({ order_id: x.order_id, message: (d.error && (d.error.message || d.error.code)) || ('오류 ' + r.status) }); }
    await new Promise(res => setTimeout(res, 120));
  }
  return { date, orders: seen, done: ok.length, already, fail: bad, left: Math.max(0, todo.length - max) };
}

// ---------- 판매 관리: 카페24 상품 품절 · 판매 재개 · 가격 · 수량 (상품 읽기 · 쓰기, 상품분류 읽기 권한) ----------
// 손님 정보는 다루지 않아요. 바꾸기는 관리자만 할 수 있어요 (사이트에서 확인 창을 거쳐요).
const SALE_NEED_W = '상품(Product) 쓰기';
async function c24p(env, token, method, path, body, need) {   // 카페24가 잠깐 바쁘면(429) 조금 쉬었다가 다시 해요
  for (let i = 0; i < 4; i++) {
    const r = await fetch(base(env) + path, { method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'X-Cafe24-Api-Version': API_VERSION }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (r.status === 429 && i < 3) { await new Promise(res => setTimeout(res, 1200 * (i + 1))); continue; }
    if (r.status === 401 || r.status === 403) throw fail(403, 'scope_product', '카페24 앱에 [' + need + '] 권한이 없어요. 개발자센터 → 앱 → 권한에서 ' + need + '을 추가하고 저장한 뒤, 사이트에서 [카페24 연결]을 다시 눌러 동의해 주세요 (' + ((d.error && d.error.message) || r.status) + ')');
    if (!r.ok) throw fail(r.status, 'cafe24', '카페24 상품 작업에 실패했어요: ' + ((d.error && d.error.message) || r.status));
    return d;
  }
}
const saleNum = v => Math.round(Number(v) || 0);
function saleProd(p) {
  const invs = {}; (p.inventories || []).forEach(x => { if (x && x.variant_code) invs[x.variant_code] = x; });
  (p.variants || []).forEach(v => { const x = invs[v.variant_code] || (Array.isArray(v.inventories) ? v.inventories[0] : v.inventories) || null; if (x) { if (x.quantity != null) v.quantity = x.quantity; if (x.use_inventory) v.use_inventory = x.use_inventory; if (x.display_soldout) v.display_soldout = x.display_soldout; } });
  const vs = (p.variants || []).map(v => ({ code: v.variant_code, name: (v.options || []).map(o => o.value).filter(Boolean).join(' / ') || '기본', display: v.display !== 'F', selling: v.selling !== 'F',
    add: saleNum(v.additional_amount), inv: v.use_inventory === 'T', qty: v.quantity == null ? null : saleNum(v.quantity), dsold: v.display_soldout === 'T' }));
  return { no: Number(p.product_no), code: p.product_code || '', name: p.product_name || '', price: saleNum(p.price), retail: saleNum(p.retail_price), display: p.display === 'T', selling: p.selling === 'T',
    opt: p.has_option === 'T', img: p.tiny_image || p.small_image || p.list_image || '', v: vs };
}
async function saleList(env, q) {
  const token = await accessToken(env), offset = Math.max(0, Math.min(8000, Number(q.get('offset')) || 0));
  const d = await c24p(env, token, 'GET', '/admin/products?shop_no=1&limit=100&offset=' + offset + '&embed=variants', null, '상품(Product) 읽기');
  const list = (d.products || []).map(saleProd);
  return { list, next: list.length >= 100 ? offset + 100 : null };
}
let saleCatMem = null;
async function saleCats(env, fresh) {
  const ok = h => h && Date.now() - h.t < 6 * 3600e3;
  if (!fresh && ok(saleCatMem)) return saleCatMem;
  if (!fresh) { const hit = JSON.parse((await env.TOKENS.get('salecats')) || 'null'); if (ok(hit)) { saleCatMem = hit; return hit; } }
  const token = await accessToken(env);
  let cats = [];
  try {
    for (let off = 0; off < 500; off += 100) { const d = await c24p(env, token, 'GET', '/admin/categories?shop_no=1&limit=100&offset=' + off, null, '상품분류(Category) 읽기'); const L = d.categories || []; cats = cats.concat(L); if (L.length < 100) break; }
  } catch (e) { return { t: Date.now(), cats: null, err: e.message }; }
  cats = cats.filter(c => c.use_display !== 'F').map(c => ({ no: Number(c.category_no), name: c.category_name || '', depth: Number(c.category_depth) || 1, parent: Number(c.parent_category_no) || 0, p: [] }));
  cats.sort((a, b) => a.depth - b.depth);
  const todo = cats.slice(0, 38); let calls = 0;   // 한 번에 외부 요청 50개까지라 카테고리는 38개까지만 봐요
  for (let i = 0; i < todo.length; i += 4) {
    await Promise.all(todo.slice(i, i + 4).map(async c => {
      if (calls++ > 44) return;
      const d = await c24p(env, token, 'GET', '/admin/products?shop_no=1&limit=100&fields=product_no&category=' + c.no, null, '상품(Product) 읽기').catch(() => null);
      c.p = d ? (d.products || []).map(x => Number(x.product_no)) : [];
    }));
  }
  const out = { t: Date.now(), cats: todo.filter(c => c.p.length || todo.some(x => x.parent === c.no)), more: cats.length > todo.length };
  saleCatMem = out; await env.TOKENS.put('salecats', JSON.stringify(out), { expirationTtl: 86400 }).catch(() => {});
  return out;
}
// ---------- 날짜 지정 주문 (손님이 비고에 "29일에 보내주세요"처럼 적은 주문) ----------
// 카페24에서 배송보류(hold) + 희망배송일을 적고, KV 'holds'에 [주문번호, 보낼 날]만 적어 둬요 (손님 정보 없음).
// 보낼 날 새벽 3시(크론)에 저절로 보류를 풀어 배송준비중으로 돌려요.
async function holdKv(env) { return JSON.parse((await env.TOKENS.get('holds')) || '[]'); }
async function holdOrders(env, token, ids) {
  const day = ms => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10), now = Date.now();
  const d = await c24get(env, token, '/admin/orders', { order_id: ids.join(','), start_date: day(now - 89 * 864e5), end_date: day(now), date_type: 'order_date', embed: 'items,receivers', limit: 100 }, '주문(Order) 읽기');
  const M = {}; (d.orders || []).forEach(o => { if (o.canceled === 'T') return; M[o.order_id] = { items: (o.items || []).map(i => ({ c: i.order_item_code, s: i.order_status || '' })), rc: (o.receivers || []).map(r => r.shipping_code).filter(Boolean) }; }); return M;
}
// ---------- 주문 상세: 배송지 바꾸기 · 메모 (손님 이름 · 주소는 카페24에만 있고 여기 저장하지 않아요) ----------
const oidOk = o => /^\d{8}-\d{7}$/.test(String(o || ''));
const whoName = who => String((who && who.email) || '').split('@')[0] || '직원';
async function c24post(env, token, path, body) { for (let i = 0; i < 4; i++) {
  const r = await fetch(base(env) + path, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'X-Cafe24-Api-Version': API_VERSION }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (r.status === 429 && i < 3) { await new Promise(res => setTimeout(res, 1200 * (i + 1))); continue; }
  if (r.status === 401 || r.status === 403) throw fail(403, 'scope_order', '카페24 앱에 [주문 쓰기] 권한이 없어요. 개발자센터 → 앱 → 권한에서 주문(쓰기)을 추가하고, 사이트에서 [카페24 연결]을 다시 눌러 주세요 (' + ((d.error && d.error.message) || r.status) + ')');
  return { ok: r.ok, d, st: r.status, msg: (d.error && d.error.message) || ('오류 ' + r.status) }; } }
async function oMemoList(env, oid) { if (!oidOk(oid)) throw fail(400, 'oid', '주문번호를 확인해 주세요');
  const token = await accessToken(env), d = await c24get(env, token, '/admin/orders/' + encodeURIComponent(oid) + '/memos', { shop_no: 1 }, '주문(Order) 읽기');
  return { memos: (d.memos || []).map(m => ({ no: m.memo_no, at: m.created_date || m.write_date || '', by: m.author_id || '', t: m.content || '' })) }; }
async function oMemoAdd(env, b, who) { const oid = b && b.order_id, t = String((b && b.text) || '').trim().slice(0, 1000);
  if (!oidOk(oid)) throw fail(400, 'oid', '주문번호를 확인해 주세요'); if (!t) throw fail(400, 'empty', '메모를 적어 주세요');
  const token = await accessToken(env), r = await c24post(env, token, '/admin/orders/' + encodeURIComponent(oid) + '/memos', { shop_no: 1, request: { content: '[' + whoName(who) + '] ' + t, use_customer_inquiry: 'F', topfix: 'F' } });
  if (!r.ok) throw fail(r.st || 500, 'cafe24', '메모를 남기지 못했어요: ' + r.msg);
  return Object.assign({ ok: true }, await oMemoList(env, oid)); }
async function reship(env, b, who) { const oid = b && b.order_id, trk = String((b && b.tracking_no) || '').replace(/[^0-9A-Za-z]/g, ''), kind = String((b && b.kind) || '이슈').slice(0, 10);
  if (!oidOk(oid)) throw fail(400, 'oid', '주문번호를 확인해 주세요'); if (trk.length < 8) throw fail(400, 'trk', '송장번호를 확인해 주세요');
  const token = await accessToken(env), carrier = await carrierOf(env, token, b && b.shipping_company_code);
  let shipOk = false, shipMsg = '';
  const r = await c24post(env, token, '/admin/shipments', { shop_no: 1, requests: [{ order_id: String(oid), tracking_no: trk, shipping_company_code: carrier.code, carrier_id: carrier.id, status: 'shipping' }] });
  if (r.ok) shipOk = true; else shipMsg = r.msg;
  const m = await c24post(env, token, '/admin/orders/' + encodeURIComponent(oid) + '/memos', { shop_no: 1, request: { content: '[' + whoName(who) + '] ' + kind + ' 재배송 · ' + (carrier.name || '택배') + ' ' + trk + (shipOk ? '' : ' (카페24 송장 칸에는 못 넣었어요: ' + shipMsg + ')'), use_customer_inquiry: 'F', topfix: 'F' } });
  if (!shipOk && !m.ok) throw fail(r.st || 500, 'cafe24', '카페24에 재배송을 남기지 못했어요: ' + shipMsg);
  return { ok: true, shipOk, memoOk: m.ok, carrier: carrier.name || '', msg: shipOk ? '' : shipMsg }; }
async function oAddr(env, b, who) { const oid = b && b.order_id, R = (b && b.receiver) || {}, cut = (v, n) => String(v || '').trim().slice(0, n);
  if (!oidOk(oid)) throw fail(400, 'oid', '주문번호를 확인해 주세요');
  const req = { name: cut(R.name, 30), cellphone: cut(R.cellphone, 20), zipcode: cut(R.zipcode, 10), address1: cut(R.address1, 200), address2: cut(R.address2, 200), shipping_message: cut(R.shipping_message, 200) };
  if (!req.name || !req.address1) throw fail(400, 'addr', '받는 분과 주소를 적어 주세요'); if (req.cellphone && !/^[0-9-]{9,14}$/.test(req.cellphone)) throw fail(400, 'addr', '휴대전화 번호를 확인해 주세요');
  const token = await accessToken(env), M = await holdOrders(env, token, [oid]), m = M[oid];
  if (!m) throw fail(404, 'none', '카페24에서 주문을 못 찾았어요 (취소된 주문이거나 3개월이 지났어요)');
  if (m.items.some(i => /^N[3-5]/.test(i.s))) throw fail(400, 'shipped', '이미 택배가 나간 주문이라 배송지를 바꿀 수 없어요');
  if (!m.rc.length) throw fail(400, 'rc', '이 주문의 배송 정보를 찾지 못했어요');
  for (const sc of m.rc.slice(0, 2)) { const r = await c24put(env, token, '/admin/orders/' + encodeURIComponent(oid) + '/receivers/' + encodeURIComponent(sc), { shop_no: 1, request: req }); if (!r.ok) throw fail(r.st || 500, 'cafe24', '배송지를 바꾸지 못했어요: ' + r.msg); }
  const note = String((b && b.note) || '').slice(0, 600);
  if (note) await c24post(env, token, '/admin/orders/' + encodeURIComponent(oid) + '/memos', { shop_no: 1, request: { content: '[' + whoName(who) + '] ' + note, use_customer_inquiry: 'F', topfix: 'F' } }).catch(() => null);
  return { ok: true }; }
async function c24put(env, token, path, body) { for (let i = 0; i < 4; i++) {
  const r = await fetch(base(env) + path, { method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'X-Cafe24-Api-Version': API_VERSION }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (r.status === 429 && i < 3) { await new Promise(res => setTimeout(res, 1200 * (i + 1))); continue; }
  if (r.status === 401 || r.status === 403) throw fail(403, 'scope_order', '카페24 앱에 [주문 쓰기] 권한이 없어요. 개발자센터 → 앱 → 권한에서 주문(쓰기)을 추가하고, 사이트에서 [카페24 연결]을 다시 눌러 주세요 (' + ((d.error && d.error.message) || r.status) + ')');
  return { ok: r.ok || r.status === 207, d, st: r.status, msg: (d.error && d.error.message) || ('오류 ' + r.status) }; } }
async function holdSet(env, b) {
  const L = (Array.isArray(b && b.list) ? b.list : []).map(x => ({ o: String(x.order_id || ''), day: String(x.day || '') })).filter(x => /^\d{8}-\d{7}$/.test(x.o) && /^\d{4}-\d\d-\d\d$/.test(x.day)).slice(0, 20);
  if (!L.length) throw fail(400, 'hold', '날짜를 정한 주문이 없어요');
  const today = kstDay(); if (L.some(x => x.day <= today)) throw fail(400, 'hold', '보낼 날은 내일 이후여야 해요');
  const token = await accessToken(env), M = await holdOrders(env, token, L.map(x => x.o)), res = {};
  const can = L.filter(x => { const m = M[x.o]; if (!m) { res[x.o] = { ok: false, msg: '카페24에서 주문을 못 찾았어요' }; return false; } if (!m.items.some(i => i.s === 'N20' || i.s === 'N22')) { res[x.o] = { ok: false, msg: '배송준비중 주문이 아니에요' }; return false; } return true; });
  const toHold = can.filter(x => M[x.o].items.some(i => i.s === 'N20'));
  if (toHold.length) { const r = await c24put(env, token, '/admin/orders', { shop_no: 1, requests: toHold.map(x => ({ order_id: x.o, process_status: 'hold', order_item_code: M[x.o].items.filter(i => i.s === 'N20').map(i => i.c) })) });
    if (!r.ok) { toHold.forEach(x => { res[x.o] = { ok: false, msg: '배송보류로 바꾸지 못했어요: ' + r.msg }; }); } }
  for (const x of can) { if (res[x.o]) continue; let wish = true;
    for (const sc of M[x.o].rc.slice(0, 2)) { const r = await c24put(env, token, '/admin/orders/' + encodeURIComponent(x.o) + '/receivers/' + encodeURIComponent(sc), { shop_no: 1, request: { wished_delivery_date: x.day } }); if (!r.ok) wish = false; }
    res[x.o] = { ok: true, wish }; }
  const ok = can.filter(x => res[x.o] && res[x.o].ok);
  if (ok.length) { const H = (await holdKv(env)).filter(h => !ok.some(x => x.o === h.o)).concat(ok.map(x => ({ o: x.o, day: x.day, at: new Date().toISOString() }))); await env.TOKENS.put('holds', JSON.stringify(H.slice(-300))); }
  ostMem = null; await env.TOKENS.delete('ost').catch(() => {});
  return { ok: true, res, done: ok.length };
}
async function holdRelease(env, ids, how) {
  ids = [...new Set((Array.isArray(ids) ? ids : []).map(String).filter(i => /^\d{8}-\d{7}$/.test(i)))].slice(0, 30); if (!ids.length) return { ok: true, res: {}, done: 0 };
  const token = await accessToken(env), M = await holdOrders(env, token, ids), res = {};
  const on = ids.filter(id => M[id] && M[id].items.some(i => i.s === 'N22'));
  ids.filter(id => !on.includes(id)).forEach(id => { res[id] = { ok: true, msg: '이미 보류가 아니에요' }; });
  if (on.length) { const r = await c24put(env, token, '/admin/orders', { shop_no: 1, requests: on.map(id => ({ order_id: id, process_status: 'unhold', order_item_code: M[id].items.filter(i => i.s === 'N22').map(i => i.c) })) });
    on.forEach(id => { res[id] = r.ok ? { ok: true } : { ok: false, msg: '보류를 풀지 못했어요: ' + r.msg }; }); }
  const okIds = ids.filter(id => res[id].ok), H = await holdKv(env), keep = H.filter(h => !okIds.includes(h.o));
  if (keep.length !== H.length) { const log = JSON.parse((await env.TOKENS.get('holdlog')) || '[]'); okIds.forEach(id => { const h = H.find(x => x.o === id); if (h) log.unshift({ o: id, day: h.day, at: new Date().toISOString(), how }); }); await env.TOKENS.put('holds', JSON.stringify(keep)); await env.TOKENS.put('holdlog', JSON.stringify(log.slice(0, 100))); }
  ostMem = null; await env.TOKENS.delete('ost').catch(() => {});
  return { ok: true, res, done: okIds.length };
}
async function holdDue(env) { const t = kstDay(), H = await holdKv(env), due = H.filter(h => h.day <= t).map(h => h.o); if (due.length) await holdRelease(env, due, '자동'); }
async function holdList(env) { return { holds: await holdKv(env), log: JSON.parse((await env.TOKENS.get('holdlog')) || '[]').slice(0, 30), today: kstDay() }; }

// 입금전(N00) · 상품준비중(N10) 주문을 배송준비중(N20)으로 넘겨요. 입금전은 먼저 입금확인(paid)을 해요
async function ostMove(env, b) {
  const from = String(b && b.from || ''); if (from !== 'N00' && from !== 'N10') throw fail(400, 'move', '입금전 · 상품준비중 주문만 넘길 수 있어요');
  const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).map(String).filter(i => /^\d{8}-\d{7}$/.test(i)))].slice(0, 40);
  if (!ids.length) throw fail(400, 'move', '넘길 주문을 골라 주세요');
  const token = await accessToken(env), day = ms => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10), now = Date.now();
  const look = async () => { const d = await c24get(env, token, '/admin/orders', { order_id: ids.join(','), start_date: day(now - 89 * 864e5), end_date: day(now), date_type: 'order_date', embed: 'items', limit: 100 }, '주문(Order) 읽기');
    const M = {}; (d.orders || []).forEach(o => { if (o.canceled === 'T') return; M[o.order_id] = (o.items || []).filter(i => !/^C|^R|^E/.test(i.order_status || '')).map(i => ({ c: i.order_item_code, s: i.order_status || '' })); }); return M; };
  const W = async (path, body) => { for (let i = 0; i < 4; i++) {
    const r = await fetch(base(env) + path, { method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'X-Cafe24-Api-Version': API_VERSION }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (r.status === 429 && i < 3) { await new Promise(res => setTimeout(res, 1200 * (i + 1))); continue; }
    if (r.status === 401 || r.status === 403) throw fail(403, 'scope_order', '카페24 앱에 [주문 쓰기] 권한이 없어요. 개발자센터 → 앱 → 권한에서 주문(쓰기)을 추가하고, 사이트에서 [카페24 연결]을 다시 눌러 주세요 (' + ((d.error && d.error.message) || r.status) + ')');
    return { ok: r.ok, d, st: r.status }; } };
  const res = {}; ids.forEach(i => { res[i] = { ok: false, msg: '지금 그 상태인 주문이 아니에요' }; });
  let M = await look();
  const want = from, mine = id => (M[id] || []).filter(x => x.s === want);
  let todo = ids.filter(id => mine(id).length);
  if (from === 'N00' && todo.length) {
    const r = await W('/admin/payments', { shop_no: 1, requests: todo.map(id => ({ order_id: id, status: 'paid' })) });
    if (!r.ok && r.st !== 207) { const m = (r.d.error && r.d.error.message) || ('오류 ' + r.st); todo.forEach(id => { res[id] = { ok: false, msg: '입금확인 실패: ' + m }; }); todo = []; }
    if (todo.length) { await new Promise(r2 => setTimeout(r2, 400)); M = await look(); }
  }
  const step = todo.filter(id => (M[id] || []).some(x => x.s === 'N10' || x.s === 'N00'));
  ids.forEach(id => { if ((M[id] || []).length && (M[id] || []).every(x => x.s === 'N20')) res[id] = { ok: true }; });
  if (step.length) {
    const r = await W('/admin/orders', { shop_no: 1, requests: step.map(id => ({ order_id: id, process_status: 'prepare', order_item_code: (M[id] || []).filter(x => x.s === 'N10' || x.s === 'N00').map(x => x.c) })) });
    if (!r.ok && r.st !== 207) { const m = (r.d.error && r.d.error.message) || ('오류 ' + r.st); step.forEach(id => { res[id] = { ok: false, msg: (from === 'N00' ? '입금확인은 됐지만 ' : '') + '배송준비중으로 바꾸지 못했어요: ' + m }; }); }
    else { await new Promise(r2 => setTimeout(r2, 400)); M = await look(); step.forEach(id => { const L = M[id] || []; res[id] = L.length && L.every(x => x.s === 'N20') ? { ok: true } : { ok: false, msg: (from === 'N00' ? '입금확인은 됐지만 ' : '') + '아직 배송준비중이 아니에요 (' + [...new Set(L.map(x => x.s))].join(',') + ')' }; }); }
  }
  ostMem = null; await env.TOKENS.delete('ost').catch(() => {});
  return { ok: true, from, res, done: ids.filter(i => res[i].ok).length };
}

// 배송대기(N21) → 배송중(N30) · 배송중(N30) → 배송완료(N40) (사용자 요청 2026-12-05)
// 카페24 배송(shipments) 상태 바꾸기: 여러 건 PUT /admin/shipments → 안 되면 한 건씩 PUT /admin/orders/{주문}/shipments/{배송번호}
// 바꾼 뒤 주문을 다시 읽어서 정말 바뀌었는지 확인해요
async function oShip(env, b) {
  const from = String(b && b.from || ''), TO = { N21: 'shipping', N30: 'shipped' }[from];
  if (!TO) throw fail(400, 'ship', '배송대기 · 배송중 주문만 넘길 수 있어요');
  const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).map(String).filter(i => /^\d{8}-\d{7}$/.test(i)))].slice(0, 100);
  if (!ids.length) throw fail(400, 'ship', '넘길 주문을 골라 주세요');
  const token = await accessToken(env), day = ms => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10), now = Date.now();
  const look = async () => { const M = {};
    for (let i = 0; i < ids.length; i += 50) {
      const d = await c24get(env, token, '/admin/orders', { order_id: ids.slice(i, i + 50).join(','), start_date: day(now - 365 * 864e5), end_date: day(now), date_type: 'order_date', embed: 'items', limit: 100 }, '주문(Order) 읽기');
      (d.orders || []).forEach(o => { if (o.canceled === 'T') return; M[o.order_id] = (o.items || []).filter(x => !/^C|^R|^E/.test(x.order_status || '')).map(x => ({ c: x.order_item_code, s: x.order_status || '', sc: x.shipping_code || '', t: x.tracking_no || '' })); }); }
    return M; };
  const W = async (path, body) => { for (let i = 0; i < 4; i++) {
    const r = await fetch(base(env) + path, { method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'X-Cafe24-Api-Version': API_VERSION }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (r.status === 429 && i < 3) { await new Promise(res => setTimeout(res, 1200 * (i + 1))); continue; }
    if (r.status === 401 || r.status === 403) throw fail(403, 'scope_order', '카페24 앱에 [주문 쓰기] 권한이 없어요. 개발자센터 → 앱 → 권한에서 주문(쓰기)을 추가하고, 사이트에서 [카페24 연결]을 다시 눌러 주세요 (' + ((d.error && d.error.message) || r.status) + ')');
    return { ok: r.ok, d, st: r.status }; } };
  const msgOf = r => (r.d && r.d.error && (r.d.error.message || r.d.error.code)) || ('오류 ' + r.st);
  const done = L => L.length > 0 && L.every(x => TO === 'shipping' ? /^N[3-5]/.test(x.s) : /^N[45]/.test(x.s));
  const res = {}; ids.forEach(i => { res[i] = { ok: false, msg: '지금 ' + (from === 'N21' ? '배송대기' : '배송중') + '인 주문이 아니에요' }; });
  let M = await look();
  const reqs = [], owner = {};
  ids.forEach(id => { const L = (M[id] || []).filter(x => x.s === from);
    if (!L.length) { if (done(M[id] || [])) res[id] = { ok: true }; return; }
    if (from === 'N21' && !L.some(x => x.t)) { res[id] = { ok: false, msg: '송장번호가 없어서 배송중으로 넘길 수 없어요' }; return; }
    const scs = [...new Set(L.map(x => x.sc).filter(Boolean))];
    if (!scs.length) { res[id] = { ok: false, msg: '카페24 배송 번호가 없어요 (송장을 먼저 넣어 주세요)' }; return; }
    scs.forEach(sc => { reqs.push({ shipping_code: sc, status: TO }); owner[sc] = id; }); });
  const errs = {};
  for (let i = 0; i < reqs.length; i += 100) {
    const chunk = reqs.slice(i, i + 100), r = await W('/admin/shipments', { shop_no: 1, requests: chunk });
    if (r.ok) continue;
    for (const q of chunk) {   // 묶음이 안 되면 한 건씩 (어느 주문이 문제인지 알려 줘요)
      let one = await W('/admin/orders/' + owner[q.shipping_code] + '/shipments/' + q.shipping_code, { shop_no: 1, request: { status: TO } });
      if (!one.ok) one = await W('/admin/shipments', { shop_no: 1, requests: [q] });
      if (!one.ok) errs[owner[q.shipping_code]] = msgOf(one);
      await new Promise(res2 => setTimeout(res2, 80)); } }
  if (reqs.length) { await new Promise(r2 => setTimeout(r2, 500)); M = await look(); }
  new Set(Object.values(owner)).forEach(id => { res[id] = done(M[id] || []) ? { ok: true } : { ok: false, msg: errs[id] || '카페24에서 아직 ' + (TO === 'shipping' ? '배송중' : '배송완료') + '으로 바뀌지 않았어요' }; });
  ostMem = null; await env.TOKENS.delete('ost').catch(() => {});
  return { ok: true, from, to: TO, res, done: ids.filter(i => res[i].ok).length };
}

async function saleSave(env, b) {
  const no = Number(b && b.no); if (!no) throw fail(400, 'sale', '상품 번호가 없어요');
  const yn = v => v === 'T' || v === 'F' ? v : null, token = await accessToken(env);
  const P = b.prod || {}, req = {};
  if (typeof P.product_name === 'string' && P.product_name.trim()) req.product_name = P.product_name.trim().slice(0, 250);
  if (P.price != null) { const v = saleNum(P.price); if (v < 0 || v > 100000000) throw fail(400, 'sale', '판매가를 확인해 주세요'); req.price = v; }
  if (P.retail_price != null) { const v = saleNum(P.retail_price); if (v < 0 || v > 100000000) throw fail(400, 'sale', '소비자가를 확인해 주세요'); req.retail_price = v; }
  if (yn(P.display)) req.display = P.display;
  if (yn(P.selling)) req.selling = P.selling;
  if (Object.keys(req).length) await c24p(env, token, 'PUT', '/admin/products/' + no, { shop_no: 1, request: req }, SALE_NEED_W);
  const V = (Array.isArray(b.vars) ? b.vars : []).slice(0, 100).map(v => { const r = { variant_code: String(v.variant_code || '') }; if (yn(v.selling)) r.selling = v.selling; if (yn(v.display)) r.display = v.display; if (v.additional_amount != null) r.additional_amount = saleNum(v.additional_amount); return r; }).filter(r => /^[A-Z0-9]{12}$/.test(r.variant_code) && Object.keys(r).length > 1);
  if (V.length) await c24p(env, token, 'PUT', '/admin/products/' + no + '/variants', { shop_no: 1, requests: V }, SALE_NEED_W);
  const I = (Array.isArray(b.inv) ? b.inv : []).slice(0, 30).filter(v => /^[A-Z0-9]{12}$/.test(String(v.variant_code || '')));
  for (const v of I) {
    const q = saleNum(v.quantity); if (q < 0 || q > 999999) throw fail(400, 'sale', '수량을 확인해 주세요');
    await c24p(env, token, 'PUT', '/admin/products/' + no + '/variants/' + v.variant_code + '/inventories', { shop_no: 1, request: { use_inventory: 'T', display_soldout: 'T', quantity: q } }, SALE_NEED_W);
  }
  return { ok: true, product: await saleOneGet(env, token, no) };
}
async function saleOneGet(env, token, no) { const d = await c24p(env, token, 'GET', '/admin/products/' + no + '?shop_no=1&embed=variants,inventories', null, '상품(Product) 읽기'); return d.product ? saleProd(d.product) : null; }
async function saleOne(env, no) { no = Number(no); if (!no) throw fail(400, 'sale', '상품 번호가 없어요'); return { product: await saleOneGet(env, await accessToken(env), no) }; }

// ---------- 배송 휴무 공지: 카페24 게시판에 글 올리기 · 내리기 (게시판 쓰기 권한 필요) ----------
async function c24Req(env, method, path, body) {
  const token = await accessToken(env);
  const r = await fetch(base(env) + path, { method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'X-Cafe24-Api-Version': API_VERSION }, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 || r.status === 403) throw fail(403, 'scope_board', '카페24 앱에 [게시판 쓰기] 권한이 없어요. 개발자센터 → 앱 → 권한에서 게시판(쓰기)을 추가하고, 사이트에서 [카페24 연결]을 다시 눌러 주세요');
  if (!r.ok) throw fail(r.status, 'cafe24', '카페24 게시판 작업에 실패했어요: ' + ((d.error && d.error.message) || r.status));
  return d;
}
async function boards(env) { const d = await c24Req(env, 'GET', '/admin/boards?shop_no=1'); return { boards: (d.boards || []).map(b => ({ no: b.board_no, name: b.board_name, type: b.board_type, use: b.use_board })) }; }
async function noticePost(env, b) {
  const no = Number(b && b.board_no), title = String(b && b.title || '').trim().slice(0, 250), content = String(b && b.content || '').trim().slice(0, 20000);
  if (!no || !title || !content) throw fail(400, 'notice', '게시판 · 제목 · 내용을 모두 넣어 주세요');
  const d = await c24Req(env, 'POST', '/admin/boards/' + no + '/articles', { shop_no: 1, requests: [{ writer: String(b.writer || '관리자').slice(0, 100), title, content, notice: b.notice ? 'T' : 'F' }] });
  const a = (d.articles || [])[0] || d.article || {};
  return { ok: true, board_no: no, article_no: a.article_no || null };
}
async function noticeDel(env, b) { const no = Number(b && b.board_no), art = Number(b && b.article_no); if (!no || !art) throw fail(400, 'notice', '지울 공지를 찾지 못했어요'); await c24Req(env, 'DELETE', '/admin/boards/' + no + '/articles/' + art + '?shop_no=1'); return { ok: true }; }

// ---------- 공지 이미지 보관: 카페24 게시판 글에 넣을 PNG를 KV에 두고 주소로 보여 줘요 ----------
async function imgPut(env, b, url) {
  const m = String(b && b.data || '').match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
  if (!m) throw fail(400, 'img', '이미지가 올바르지 않아요');
  const bin = Uint8Array.from(atob(m[1]), c => c.charCodeAt(0));
  if (bin.length > 6 * 1024 * 1024) throw fail(400, 'img', '이미지가 너무 커요 (6MB까지)');
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  await env.TOKENS.put('img:' + id, bin, { expirationTtl: 60 * 60 * 24 * 400 });
  return { ok: true, id, url: url.origin + '/img/' + id + '.png' };
}
async function imgGet(env, id) {
  const v = await env.TOKENS.get('img:' + id, { type: 'arrayBuffer' });
  if (!v) return new Response('not found', { status: 404 });
  return new Response(v, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=31536000, immutable', 'Access-Control-Allow-Origin': '*' } });
}

// ---------- 경매 가격 (공공데이터포털 · 한국농수산식품유통공사 전국 공영도매시장 정산정보 · 농축수산물 표준코드) ----------
// 인증키는 Cloudflare Secret DATA_GO_KR_KEY 에만 있어요. 가락시장 = 도매시장코드 110001
const AUC_BASE = 'https://apis.data.go.kr/B552845';
const aucKey = env => { const k = String(env.DATA_GO_KR_KEY || '').trim(); if (!k) throw fail(500, 'nokey', 'Cloudflare에 공공데이터 인증키(DATA_GO_KR_KEY)가 없어요'); return /%[0-9A-Fa-f]{2}/.test(k) ? decodeURIComponent(k) : k; };
const aucYmd = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '';
const aucKst = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const aucList = d => { const it = d && d.response && d.response.body && d.response.body.items; const x = it && (it.item || it); return Array.isArray(x) ? x : x && typeof x === 'object' ? [x] : []; };
async function aucCall(env, path, params, ttl) {
  const u = new URL(AUC_BASE + path); u.searchParams.set('serviceKey', aucKey(env)); u.searchParams.set('returnType', 'json');
  Object.entries(params || {}).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') u.searchParams.set(k, String(v)); });
  const ckey = new Request('https://auc-cache.local' + path + '?' + Object.entries(params || {}).filter(([, v]) => v !== undefined && v !== null && v !== '').sort().map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&'));
  if (ttl) { try { const hit = await caches.default.match(ckey); if (hit) return await hit.json(); } catch (e) {} }
  const r = await fetch(u.toString(), { headers: { Accept: 'application/json' } }), t = await r.text(); let d;
  try { d = JSON.parse(t); } catch (e) { const m = t.match(/<returnAuthMsg>([^<]+)|<errMsg>([^<]+)|<resultMsg>([^<]+)/); throw fail(502, 'auc', '공공데이터 응답을 읽지 못했어요' + (m ? ' (' + (m[1] || m[2] || m[3]) + ')' : ' (' + r.status + ')')); }
  const h = d && d.response && d.response.header; if (h && h.resultCode && !/^0+$/.test(String(h.resultCode))) throw fail(502, 'auc', '공공데이터 오류: ' + (h.resultMsg || h.resultCode));
  if (ttl) { try { await caches.default.put(ckey, new Response(JSON.stringify(d), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=' + ttl } })); } catch (e) {} }
  return d; }
async function aucAll(env, path, params, ttl, maxPage) { let out = [], total = 0;
  for (let pg = 1; pg <= (maxPage || 8); pg++) { const d = await aucCall(env, path, Object.assign({ pageNo: pg, numOfRows: 1000 }, params), ttl); const L = aucList(d); total = Number(d.response.body.totalCount) || 0; out = out.concat(L); if (!L.length || out.length >= total) break; }
  return { list: out, total }; }
async function aucRoute(env, url) { const q = url.searchParams, p = url.pathname;
  if (p === '/auc/goods' && q.get('all') === '1') { const { list, total } = await aucAll(env, '/katCode/goods', {}, 7 * 86400, 20); return { total, v: 1, list: list.map(g => [g.gds_lclsf_cd, g.gds_mclsf_cd, g.gds_sclsf_cd, g.gds_lclsf_nm, g.gds_mclsf_nm, g.gds_sclsf_nm]) }; }   // 품목 이름표 전체 (사이트가 기기에 기억하고 기기 안에서 찾아요)
  if (p === '/auc/goods') return aucGoods(env, q.get('q') || '');
  if (p === '/auc/corps') return aucCorps(env, q.get('mrkt') || '110001');
  if (p === '/auc/markets') { const { list } = await aucAll(env, '/katCode/wholesaleMarkets', {}, 7 * 86400, 2); return { list: list.map(m => ({ cd: m.whsl_mrkt_cd, nm: m.whsl_mrkt_nm })) }; }
  if (p === '/auc/day') return aucDay(env, q);
  if (p === '/auc/range') return aucRange(env, q);
  if (p === '/auc/dh') return aucDh(q);
  throw fail(404, 'not_found', '찾지 못한 경로예요'); }
// 동화청과 홈페이지 일일 경매가 (사용자 요청 2026-12-04): 공공데이터에는 '기타 양채류'로만 와서 애플민트 같은 품종이 빠져요.
// 동화청과 사이트(가락시장)는 등급 칸에 품종(애플민 · 세이지 · 챠이브 …)을 적어 줘서, 그 표를 읽어 와요. 손님 정보 없음 · 인증키 없음.
const DH_URL = 'http://www.donghwafp.com/web/contents/circulation/DailyMP_Vegetable.aspx';
const dhTxt = h => String(h || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const dhNum = v => Number(String(v || '').replace(/[^\d.-]/g, '')) || 0;
async function aucDh(q) { const day = aucYmd(q.get('date')); if (!day) throw fail(400, 'date', '날짜를 확인해 주세요 (예: 2026-12-03)');
  const code = String(q.get('code') || '26800').replace(/\D/g, '') || '26800';
  const ckey = new Request('https://auc-cache.local/dh?d=' + day + '&c=' + code), ttl = day < aucKst() ? 30 * 86400 : 600;
  try { const hit = await caches.default.match(ckey); if (hit) return await hit.json(); } catch (e) {}
  const H = { 'User-Agent': 'Mozilla/5.0', Accept: 'text/html' };
  const r1 = await fetch(DH_URL, { headers: H }); if (!r1.ok) throw fail(502, 'dh', '동화청과 사이트를 열지 못했어요 (' + r1.status + ')');
  const p1 = await r1.text(), hid = n => { const m = p1.match(new RegExp('id="' + n + '" value="([^"]*)"')); return m ? m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>') : ''; };
  const f = new URLSearchParams({ __EVENTTARGET: 'ctl00$CPH_Content$ctlSearch', __EVENTARGUMENT: '', __VIEWSTATE: hid('__VIEWSTATE'), __VIEWSTATEGENERATOR: hid('__VIEWSTATEGENERATOR'), __EVENTVALIDATION: hid('__EVENTVALIDATION'), 'ctl00$CPH_Content$txtSearchDate': day, 'ctl00$CPH_Content$ctlgoodCode': code });
  const r2 = await fetch(DH_URL, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/x-www-form-urlencoded', Referer: DH_URL }, H), body: f.toString() });
  if (!r2.ok) throw fail(502, 'dh', '동화청과 사이트 응답이 이상해요 (' + r2.status + ')');
  const p2 = await r2.text(), a = p2.indexOf('<tbody'), b = p2.indexOf('</tbody>', a), rows = [];
  if (a >= 0) (p2.slice(a, b).match(/<tr[\s\S]*?<\/tr>/g) || []).forEach(tr => { const td = tr.match(/<td[^>]*>[\s\S]*?<\/td>/g) || [], c = td.map(dhTxt);   // 전일대비: <span class="up|down"> 으로 오르내림
    const sg = td[6] && /class="(down|dn)/.test(td[6]) ? -1 : 1; if (c.length >= 6 && c[0]) rows.push({ n: c[0], g: c[1], kg: dhNum(c[2]), lo: dhNum(c[3]), hi: dhNum(c[4]), avg: dhNum(c[5]), dd: c[6] ? sg * Math.abs(dhNum(c[6])) : null }); });
  const out = { date: day, code, rows, src: '동화청과' };
  try { await caches.default.put(ckey, new Response(JSON.stringify(out), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=' + (rows.length ? ttl : 600) } })); } catch (e) {}
  return out; }
const aucNz = s => String(s || '').replace(/\s/g, '').toLowerCase();
async function aucGoods(env, q) {   // 품목 이름으로 찾기 (일주일 동안 기억)
  const { list, total } = await aucAll(env, '/katCode/goods', {}, 7 * 86400, 20), qq = aucNz(q), AL = { 바질: '바실', 자스민: '쟈스민', 재스민: '쟈스민', 페퍼민트: '페파민트', 페퍼: '페파', 루꼴라: '로케트', 루콜라: '로케트', 라벤더: '라벤다' }, q2 = Object.keys(AL).reduce((t, k) => t.replace(k, AL[k]), qq);
  const all = list.map(g => ({ l: g.gds_lclsf_cd, ln: g.gds_lclsf_nm, m: g.gds_mclsf_cd, mn: g.gds_mclsf_nm, s: g.gds_sclsf_cd, sn: g.gds_sclsf_nm }));
  const has = g => [qq, q2].some(x => x && (aucNz(g.sn).includes(x) || aucNz(g.mn).includes(x))), hit = qq ? all.filter(has) : [];
  const food = g => /채소|양채|엽경채|산채|과채|근채|조미/.test(g.ln) ? 0 : 1; hit.sort((a, b) => food(a) - food(b) || (aucNz(a.mn).includes(qq) ? 0 : 1) - (aucNz(b.mn).includes(qq) ? 0 : 1));
  return { total, count: all.length, list: hit.slice(0, 40) }; }
async function aucCorps(env, mrkt) { const { list } = await aucAll(env, '/katCode/corps', {}, 7 * 86400, 5);
  return { list: list.filter(c => String(c.corp_cd || '').startsWith(String(mrkt))).map(c => ({ cd: c.corp_cd, nm: c.corp_nm })) }; }
const aucCond = (q, day) => { const c = { 'cond[trd_clcln_ymd::EQ]': day, 'cond[whsl_mrkt_cd::EQ]': String(q.get('mrkt') || '110001').replace(/\D/g, '') };
  [['l', 'gds_lclsf_cd'], ['m', 'gds_mclsf_cd'], ['s', 'gds_sclsf_cd'], ['corp', 'corp_cd']].forEach(([k, f]) => { const v = String(q.get(k) || '').replace(/[^0-9A-Za-z]/g, ''); if (v) c['cond[' + f + '::EQ]'] = v; }); return c; };
const aucRow = x => ({ corp: x.corp_nm || '', cc: x.corp_cd || '', n: x.gds_sclsf_nm || '', mn: x.gds_mclsf_nm || '', u: (x.unit_qty ? Number(x.unit_qty) : '') + (x.unit_nm || ''), pkg: x.pkg_nm || '', sz: x.sz_nm || '', grd: x.grd_nm || '', org: x.plor_nm || '', se: x.trd_se || '',
  q: Number(x.unit_tot_qty) || 0, lo: Number(x.lwprc) || 0, avg: Number(x.avgprc) || 0, hi: Number(x.hgprc) || 0, tot: Number(x.totprc) || 0 });
async function aucDay(env, q) { const day = aucYmd(q.get('date')); if (!day) throw fail(400, 'date', '날짜를 확인해 주세요 (예: 2026-11-28)');
  const ttl = day < aucKst() ? 30 * 86400 : 600, { list, total } = await aucAll(env, '/katSale/trades', aucCond(q, day), ttl, 6);
  return { date: day, total, rows: list.map(aucRow) }; }
async function aucRange(env, q) {   // 여러 날(최대 30일)을 한 번에: 날마다 단위별로 묶어 평균 · 최저 · 최고 · 물량 (지난날은 사이트가 기기에 기억해요)
  const days = [...new Set(String(q.get('days') || '').split(',').map(aucYmd).filter(Boolean))].slice(0, 30); if (!days.length) throw fail(400, 'days', '날짜를 골라 주세요');
  const out = [];
  for (let i = 0; i < days.length; i += 6) { const part = await Promise.all(days.slice(i, i + 6).map(async d => { try { const { list } = await aucAll(env, '/katSale/trades', aucCond(q, d), 0, 1); const U = {};
      list.map(aucRow).forEach(r => { const k = r.u || '-'; const x = U[k] = U[k] || { q: 0, w: 0, lo: 0, hi: 0, n: 0 }; x.n++; x.q += r.q; x.w += r.avg * (r.q || 1); x.lo = x.lo ? Math.min(x.lo, r.lo || x.lo) : r.lo; x.hi = Math.max(x.hi, r.hi); x.qq = (x.qq || 0) + (r.q || 1); });
      Object.values(U).forEach(x => { x.avg = Math.round(x.w / (x.qq || 1)); delete x.w; delete x.qq; }); return { d, units: U }; } catch (e) { return { d, err: e.message || String(e) }; } })); out.push(...part); }
  return { days: out }; }


// ---------- AI 상담사 (Claude) ----------
// 사이트 사용 설명서만 해요 (사용자 요청 2026-12-01): 무슨 기능인지 · 어떻게 쓰는지 · 어디로 가는지. 그 밖의 질문엔 답하지 않아요.
// 안내서(docs/ai_guide.md, 공개 저장소)를 읽고, 로그인한 사람의 등급으로 못 쓰는 기능이면 한 줄로 알려요.
// 하루 300번 (가게 전체 · 한국 시간 0시에 다시 0). 손님 전화번호 · 주문번호 · 주소는 보내기 전에 한 번 더 가려요.
const AI_SUPER = 'llchtj0508', AI_MODEL = 'claude-haiku-5-5',   // AI 종류: Haiku 5.5 (사용자 요청 2026-12-01, Sonnet → Haiku · 빠르고 쌈)
      AI_DAY_MAX = 300, AI_USER_MAX = 300;   // 하루 300번 (사용자 요청 2026-12-01, 100 → 300)
const AI_GUIDE_URL = 'https://herb5-i.github.io/herb5_order/docs/ai_guide.md';
let aiGuideMem = { t: '', at: 0 };
async function aiGuide() {
  if (aiGuideMem.t && Date.now() - aiGuideMem.at < 10 * 60e3) return aiGuideMem.t;
  try { const r = await fetch(AI_GUIDE_URL, { cf: { cacheTtl: 300 } }); if (r.ok) aiGuideMem = { t: await r.text(), at: Date.now() }; } catch (e) {}
  return aiGuideMem.t;
}
async function aiUserKey(email) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('herb5-ai|' + email)); return [...new Uint8Array(b)].slice(0, 6).map(x => x.toString(16).padStart(2, '0')).join(''); }
async function aiCount(env) { try { return JSON.parse((await env.TOKENS.get('ai:' + kstDay())) || 'null') || { t: 0, u: {} }; } catch (e) { return { t: 0, u: {} }; } }
async function aiLeft(env, who) { const c = await aiCount(env), k = await aiUserKey(who.email); return { day: kstDay(), used: c.t, max: AI_DAY_MAX, me: c.u[k] || 0, lvl: who.lvl, ready: !!env.ANTHROPIC_API_KEY }; }
function aiMask(s) {
  return String(s || '').replace(/01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}/g, '●●●-●●●●-●●●●').replace(/0\d{1,2}[-.\s]\d{3,4}[-.\s]\d{4}/g, '●●●-●●●-●●●●')
    .replace(/\d{8}-\d{7}/g, '●●●●●●●●-●●●●●●●').replace(/\d{5,}(?=\s*(번지|호))/g, '●●●');
}
const AI_LVL = { super: '서버관리자', admin: '관리자', guest: '게스트' };
// 말투 · 답 모양 규칙은 docs/ai_rules.md (사이트 주소로 10분마다 새로 읽어요 — 말투를 바꿔도 worker를 다시 올릴 필요 없어요). 못 읽으면 아래 기본값.
const AI_RULES_URL = 'https://herb5-i.github.io/herb5_order/docs/ai_rules.md';
const AI_RULES_DEF = `너는 허브(생잎) · 식용꽃 쇼핑몰 '허브아이'의 업무용 사이트 안에 있는 'AI 상담사'야. 너는 사이트 사용 설명서 역할만 해. 친절하고 다정한 말투(해요체)로, 보기 좋게 써.

[답 모양 — 꼭 이 틀로]
📌 한 줄 요약
(무슨 기능인지 한두 문장. 예: 송장 등록은 택배 송장번호를 카페24 주문에 한 번에 넣어 주는 기능이에요 📦)

✅ 이렇게 써요
1. ...
2. ...
(3~6줄. 화면 버튼 이름은 [송장 등록]처럼 대괄호로, 안내서에 있는 실제 이름 그대로)

👉 어디로 가요
(탭 이름과 칸 이름 한 줄. 예: 정리 탭 → [송장 등록])
@@이동: 탭 이름

- 조심할 점이 꼭 있을 때만 "👉 어디로 가요" 앞에 "⚠️ ..." 한 줄을 넣어.
- 📌 ✅ 👉 로 시작하는 줄은 제목이라 그 줄에는 제목만 써. 제목과 제목 사이에는 빈 줄 하나.
- 이모지는 제목 말고 문장 끝에 1~2개만 (😊 🌿 📦 🙏 정도).
- @@이동 탭 이름은 홈 · 정리 · 집계 보기 · 재고 관리 · 이슈 관리 · 고객 관리 · 기록·통계 · 시장 · 규칙 관리 중 하나. 갈 탭이 없으면 "👉 어디로 가요"와 @@이동 줄을 빼.

[답하지 않는 것]
사이트 사용법이 아닌 질문(손님 답장 써 주기, 재고 · 주문 숫자, 가게 정보 · 배송 · 마감 · 보관법, 일 처리 판단, 잡담 등)에는 이 모양으로만 답해:
😊 저는 사이트 기능 사용법만 알려 드려요.

💡 궁금한 기능 이름을 물어봐 주세요. (예: 송장 등록, 재고 고치기)

[등급]
질문한 사람 등급은 {등급}이야. 이 등급이 못 쓰는 기능이면(안내서 "1-4. 등급별로 할 수 있는 것" 표 기준) 사용법 대신 이 모양으로만 답해:
😥 {등급}는 이 기능을 쓸 수 없어요.

👉 {부탁}에게 부탁해 주세요 🙏

[그 밖에]
- 고등학생도 알아듣게 쉬운 말, 짧은 문장. 어려운 말(API, 서버, 동기화 등)은 풀어서.
- 표 · # 제목은 쓰지 마. 굵게(**)는 꼭 필요한 낱말 한두 개만.
- 덧붙이는 팁 · 예시 · 숫자 · 배경 이야기는 쓰지 마.
- 안내서에 없는 기능은 지어내지 마: "😥 그 기능은 안내서에 없어서 잘 모르겠어요."
- 너는 사이트 데이터를 직접 바꾸지 못해. 어디서 누르는지만 알려 줘.
- "더 쉽게 설명해 줘"라고 하면 같은 틀로, 더 짧고 쉬운 말로 다시 써.`;
let aiRulesMem = { t: '', at: 0 };
async function aiRulesTxt() {
  if (aiRulesMem.t && Date.now() - aiRulesMem.at < 10 * 60e3) return aiRulesMem.t;
  try { const r = await fetch(AI_RULES_URL, { cf: { cacheTtl: 300 } }); if (r.ok) { const t = await r.text(); if (t.includes('{등급}')) aiRulesMem = { t, at: Date.now() }; } } catch (e) {}
  return aiRulesMem.t || AI_RULES_DEF;
}
async function aiRules(lvl) {
  return (await aiRulesTxt()).split('{등급}').join(AI_LVL[lvl]).split('{부탁}').join(lvl === 'admin' ? '서버관리자' : '관리자') + '\n- 날짜 · 시간은 한국 시간이야. 오늘은 ' + kstDay() + '.';
}
async function aiChat(env, b, who, cors) {
  if (!env.ANTHROPIC_API_KEY) throw fail(503, 'ai_off', 'AI 상담사 준비 중이에요. 사장님이 AI 사용 키를 넣으면 쓸 수 있어요.');
  const lvl = who.lvl || 'guest';
  const raw = (Array.isArray(b && b.messages) ? b.messages : []).slice(-10);
  let msgs = raw.filter(m => m && (m.role === 'user' || m.role === 'assistant') && String(m.content || '').trim())
    .map(m => ({ role: m.role, content: aiMask(String(m.content).slice(0, 4000)), img: m.img }));
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') throw fail(400, 'ai_q', '질문을 적어 주세요');
  // 사진 (사용자 요청 2026-12-03): 마지막 질문에 붙은 사진만 AI에게 같이 보여줘요 · 3장까지 · 한 장 4MB까지 · 어디에도 저장 안 해요
  const IMG_T = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  msgs = msgs.map((m, i) => {
    const im = i === msgs.length - 1 && m.role === 'user' && Array.isArray(m.img) ? m.img.slice(0, 3).filter(x => x && IMG_T.includes(x.t) && typeof x.d === 'string' && x.d.length > 100 && x.d.length < 5.4e6 && /^[A-Za-z0-9+/=]+$/.test(x.d.slice(0, 200))) : [];
    return im.length ? { role: 'user', content: [...im.map(x => ({ type: 'image', source: { type: 'base64', media_type: x.t, data: x.d } })), { type: 'text', text: m.content }] } : { role: m.role, content: m.content };
  });
  // 하루 300번 (가게 전체) — 묻기 전에 먼저 세요
  const c = await aiCount(env), uk = await aiUserKey(who.email);
  if (c.t >= AI_DAY_MAX) throw fail(429, 'ai_day', `오늘 AI 상담사 질문 ${AI_DAY_MAX}번을 다 썼어요 (가게 전체). 내일 0시부터 다시 쓸 수 있어요.`);
  if ((c.u[uk] || 0) >= AI_USER_MAX) throw fail(429, 'ai_me', `오늘 내 질문 ${AI_USER_MAX}번을 다 썼어요. 내일 0시부터 다시 쓸 수 있어요.`);
  c.t++; c.u[uk] = (c.u[uk] || 0) + 1;
  await env.TOKENS.put('ai:' + kstDay(), JSON.stringify(c), { expirationTtl: 3 * 86400 });
  const guide = await aiGuide();
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2026-10-21' },   // Haiku는 거절 시 다른 AI로 넘기기(fallbacks)가 없어요
    body: JSON.stringify({
      model: AI_MODEL, max_tokens: 4000, stream: true,
      output_config: { effort: 'low' },
      system: [
        { type: 'text', text: '[허브아이 사이트 안내서]\n' + (guide || '(안내서를 불러오지 못했어요. 모르는 건 모른다고 답해.)'), cache_control: { type: 'ephemeral' } },
        { type: 'text', text: await aiRules(lvl) }
      ],
      messages: msgs
    })
  });
  if (!r.ok) {
    const t = await r.text().catch(() => ''); let m = 'AI가 잠깐 답하지 못했어요. 조금 뒤 다시 물어봐 주세요.';
    if (r.status === 401) m = 'AI 사용 키가 맞지 않아요. 사장님이 Cloudflare의 ANTHROPIC_API_KEY를 확인해 주세요.';
    else if (r.status === 402 || /credit|billing|balance/i.test(t)) m = 'AI 충전금이 다 떨어졌어요. 사장님이 Anthropic 콘솔에서 충전해 주세요.';
    else if (r.status === 429) m = /spend_limit/i.test(t) ? '이번 달 AI 사용 한도에 닿았어요. 사장님이 콘솔에서 한도를 확인해 주세요.' : 'AI가 지금 바빠요. 잠시 뒤 다시 물어봐 주세요.';
    throw fail(502, 'ai_up', m);
  }
  // 받은 글자를 그대로 사이트로 흘려보내요 (글자만, 한 줄씩 생기는 대로)
  const { readable, writable } = new TransformStream(), w = writable.getWriter(), enc = new TextEncoder();
  (async () => {
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '', refused = false;
    try {
      for (;;) { const { done, value } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true });
        let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line.startsWith('data:')) continue;
          let ev; try { ev = JSON.parse(line.slice(5)); } catch (e) { continue; }
          if (ev.type === 'content_block_delta' && ev.delta && ev.delta.type === 'text_delta' && ev.delta.text) await w.write(enc.encode(ev.delta.text));
          else if (ev.type === 'message_delta' && ev.delta && ev.delta.stop_reason === 'refusal') refused = true;
          else if (ev.type === 'error') await w.write(enc.encode('\n\n⚠️ AI가 답하다가 멈췄어요. 다시 물어봐 주세요.')); } }
      if (refused) await w.write(enc.encode('\n\n⚠️ 이 질문에는 답할 수 없어요. 다르게 물어봐 주세요.'));
    } catch (e) { try { await w.write(enc.encode('\n\n⚠️ 연결이 끊겼어요. 다시 물어봐 주세요.')); } catch (_) {} }
    try { await w.close(); } catch (e) {}
  })();
  return new Response(readable, { headers: Object.assign({ 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-AI-Used': String(c.t), 'X-AI-Me': String(c.u[uk]) }, cors) });
}


// ---------- 상태창 알림 (푸시 · 사용자 요청 2026-12-15 '앱이 꺼져 있어도 상태창으로 · 진동이나 벨소리') ----------
// 휴대폰마다 받은 알림 번호(FCM 토큰)는 공용 stock/pushtok {t: {k…: {tok, by, at, ua}}} · 알림 열쇠(공개 VAPID 키)는 같은 문서 vk (사이트가 씀)
// 보내기는 Firebase 서비스 계정(FIREBASE_SA, 네이버 로그인과 같은 키)으로 FCM에 · 자동 품절 알림은 stock/autosold.al 중 확인 안 한 것
let gTok = null;
async function gAccess(env) {   // 서비스 계정으로 Google 출입증 (Firestore 읽기 · 쓰기 + 알림 보내기, 1시간)
  if (gTok && gTok.exp > Date.now() + 60e3) return gTok.t;
  let sa; try { sa = JSON.parse(env.FIREBASE_SA); } catch (e) { throw fail(500, 'push_sa', 'Cloudflare에 FIREBASE_SA(Firebase 서비스 계정 키)가 없거나 JSON이 아니에요'); }
  const pem = String(sa.private_key || '').replace(/-----[^-]+-----/g, '').replace(/\s+/g, ''), der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']), now = Math.floor(Date.now() / 1000);
  const head = b64uStr(JSON.stringify({ alg: 'RS256', typ: 'JWT' })), pay = b64uStr(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const jwt = head + '.' + pay + '.' + b64u(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(head + '.' + pay)));
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }).toString() });
  const j = await r.json().catch(() => ({})); if (!r.ok || !j.access_token) throw fail(500, 'push_sa', 'Google 출입증을 못 받았어요 (' + r.status + ')');
  gTok = { t: j.access_token, exp: Date.now() + (Number(j.expires_in) || 3600) * 1000, p: sa.project_id }; return gTok.t;
}
const fsv = v => { if (!v || typeof v !== 'object') return null; if ('stringValue' in v) return v.stringValue; if ('integerValue' in v) return Number(v.integerValue); if ('doubleValue' in v) return v.doubleValue; if ('booleanValue' in v) return v.booleanValue; if ('nullValue' in v) return null; if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fsv); if ('mapValue' in v) { const o = {}; Object.entries(v.mapValue.fields || {}).forEach(([k, x]) => { o[k] = fsv(x); }); return o; } return null; };
const fsUrl = (env, id) => `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT || (gTok && gTok.p)}/databases/(default)/documents/stock/${id}`;
async function fsGet(env, id) { const t = await gAccess(env), r = await fetch(fsUrl(env, id), { headers: { Authorization: 'Bearer ' + t } }); if (r.status === 404) return {}; if (!r.ok) throw fail(500, 'push_fs', '저장소를 못 읽었어요 (' + r.status + ')'); const d = await r.json(); return fsv({ mapValue: { fields: d.fields || {} } }); }
async function pushTo(env, toks, msg) {   // 휴대폰마다 보내요 · 없어진 번호는 지워요
  const t = await gAccess(env), proj = env.FIREBASE_PROJECT || gTok.p, dead = []; let ok = 0;
  for (const [id, x] of toks.slice(0, 40)) {
    const r = await fetch(`https://fcm.googleapis.com/v1/projects/${proj}/messages:send`, { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: { token: x.tok, data: Object.fromEntries(Object.entries(msg).map(([k, v]) => [k, String(v)])), webpush: { headers: { Urgency: 'high', TTL: '86400' } }, android: { priority: 'high' } } }) });
    if (r.ok) ok++; else { const j = await r.json().catch(() => ({})), st = String((j.error && j.error.status) || ''); if (r.status === 404 || st === 'NOT_FOUND' || st === 'UNREGISTERED' || (r.status === 400 && /registration|token/i.test(JSON.stringify(j)))) dead.push(id); } }
  if (dead.length) { try { const u = new URL(fsUrl(env, 'pushtok')); dead.forEach(id => u.searchParams.append('updateMask.fieldPaths', 't.' + id)); await fetch(u, { method: 'PATCH', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: {} }) }); } catch (e) {} }
  return { ok, dead: dead.length, n: Math.min(toks.length, 40) };
}
async function pushAv(env, o) {   // 확인 안 한 자동 품절 알림을 보내요 · 새 알림이면 바로, 같은 알림이면 25분(크론은 55분)에 한 번
  if (!env.FIREBASE_SA) return { sent: 0, why: 'sa' };
  const T = await fsGet(env, 'pushtok'), toks = pushToks(T, 'avsold'); if (!toks.length) return { sent: 0, why: 'notok' }; if (pushQuiet(pushCfg(T))) return { sent: 0, why: 'quiet' };
  const A = await fsGet(env, 'autosold'), L = (A.al || []).filter(a => a && !a.ack); if (!L.length) return { sent: 0, why: 'none' };
  const sig = L.map(a => a.id).join(','), last = JSON.parse((await env.TOKENS.get('push:av')) || '{}'), h = new Date(Date.now() + 9 * 3600e3).getUTCHours(), fresh = sig !== last.sig && L.some(a => !String(last.sig || '').split(',').includes(a.id));
  if (!fresh) { if (Date.now() - (last.at || 0) < (o.cron ? 55 : 25) * 60e3) return { sent: 0, why: 'wait' }; }
  const nm = L.slice(0, 4).map(a => a.n + ' ' + (a.o || []).join('·')).join(', ') + (L.length > 4 ? ' 외 ' + (L.length - 4) + '건' : '');
  await env.TOKENS.put('push:av', JSON.stringify({ sig, at: Date.now() }));
  const r = await pushTo(env, toks, { title: '🚫 자동 품절 ' + L.length + '건 · 확인해 주세요', body: nm, tag: 'avsold', go: 'avsold' });
  return Object.assign({ sent: r.ok }, r);
}
async function pushRoute(env, b, who) {
  if (b.k === 'test') { const T = await fsGet(env, 'pushtok'), id = String(b.id || ''), x = (T.t || {})[id]; if (!x || !x.tok) throw fail(400, 'push_none', '이 기기 알림 번호가 아직 저장되지 않았어요');
    return pushTo(env, [[id, x]], { title: '🌿 허브아이 알림 시험', body: '이렇게 상태창으로 알려 드려요 · 자동 품절이 생기면 이 모양으로 와요', tag: 'test', go: 'avsold' }); }
  if (b.k === 'testall') {   // 전체 시험 알림: 서버관리자만 (사용자 요청 2026-12-16)
    if (who.lvl !== 'super') throw fail(403, 'super', '서버관리자만 보낼 수 있어요');
    const last = Number((await env.TOKENS.get('push:testall')) || 0); if (Date.now() - last < 60e3) throw fail(429, 'push_wait', '방금 보냈어요 · 1분 뒤에 다시 보내 주세요');
    const T = await fsGet(env, 'pushtok'), toks = Object.entries(T.t || {}).filter(([id, x]) => /^k[a-z0-9]{6,40}$/.test(id) && x && x.tok); if (!toks.length) throw fail(400, 'push_none', '알림을 받는 기기가 아직 없어요');
    await env.TOKENS.put('push:testall', String(Date.now()), { expirationTtl: 3600 });
    return pushTo(env, toks, { title: '🌿 허브아이 알림 시험', body: '모든 기기에 보낸 시험 알림이에요 · 이 알림이 보이면 잘 받고 있어요', tag: 'testall', go: '' }); }
  if (b.k === 'ev') return pushEvs(env, Array.isArray(b.ev) ? b.ev : []);   // 사이트가 찾은 알림 (같은 알림은 한 번만)
  if (b.k === 'avsold') return pushAv(env, {});
  throw fail(400, 'push_k', '알 수 없는 알림이에요');
}

// ---------- 상태창 알림 종류 · 설정 (사용자 요청 2026-12-16) ----------
// 설정 = stock/pushtok.cfg {on, q: [쉬기 시작 시, 끝 시], tab: {탭: {on, who: [서버관리자, 관리자, 게스트]}}, off: {알림: true}} · 기기마다 t.id.r = 등급
// 같은 알림은 KV pe:id 로 한 번만 (사이트 · 크론이 같은 id를 써요)
const PUSH_EV = { rsv: 'home', todo: 'home', eve: 'home', load: 'home', pm: 'run', kt: 'run', nsw: 'run', avsold: 'stock', out: 'stock', po: 'stock', claim: 'issue', parcel: 'issue', bz: 'crm', call: 'crm', fb: 'ai', fbnote: 'ai' };
const PUSH_WHO0 = { home: [1, 1, 1], run: [1, 1, 0], stock: [1, 1, 1], issue: [1, 1, 0], crm: [1, 1, 0], ai: [1, 1, 0] }, PUSH_RI = { super: 0, admin: 1, guest: 2 };
function pushCfg(T) { const c = (T && T.cfg) || {}; return { on: c.on !== false, q: Array.isArray(c.q) && c.q.length === 2 ? c.q.map(Number) : [22, 7], tab: c.tab || {}, off: c.off || {} }; }
function pushQuiet(C) { const [s, e] = C.q; if (!(s >= 0) || !(e >= 0) || s === e) return false; const h = new Date(Date.now() + 9 * 3600e3).getUTCHours(); return s < e ? h >= s && h < e : h >= s || h < e; }
function pushToks(T, code) { const C = pushCfg(T), tab = PUSH_EV[code]; if (!tab || !C.on || C.off[code] === true) return []; const tb = C.tab[tab] || {}; if (tb.on === false) return [];
  const who = Array.isArray(tb.who) && tb.who.length === 3 ? tb.who : PUSH_WHO0[tab];
  return Object.entries(T.t || {}).filter(([id, x]) => /^k[a-z0-9]{6,40}$/.test(id) && x && x.tok && who[PUSH_RI[x.r] === undefined ? 1 : PUSH_RI[x.r]]); }
async function pushEvs(env, evs, T) { if (!env.FIREBASE_SA) return { sent: 0, why: 'sa' }; T = T || await fsGet(env, 'pushtok'); if (pushQuiet(pushCfg(T))) return { sent: 0, quiet: 1 };
  let sent = 0, skip = 0;
  for (const e of evs.slice(0, 4)) { const id = String((e && e.id) || '').slice(0, 120), c = String((e && e.c) || ''); if (!id || !PUSH_EV[c]) { skip++; continue; }
    const toks = pushToks(T, c); if (!toks.length) { skip++; continue; }
    const k = 'pe:' + id; if (await env.TOKENS.get(k)) { skip++; continue; } await env.TOKENS.put(k, '1', { expirationTtl: 3 * 86400 });
    const r = await pushTo(env, toks, { title: String(e.t || '허브아이').slice(0, 80), body: String(e.b || '').slice(0, 180), tag: c + (e.tag ? '|' + String(e.tag).slice(0, 30) : ''), go: /^[a-z]{1,12}$/.test(e.go || '') ? e.go : c }); sent += r.ok; }
  return { sent, skip }; }
// 크론(10분마다): 사이트가 꺼져 있어도 시간 맞춰 보내야 하는 것만 · 손님 이름은 안 보내요
async function pushCron(env) { if (!env.FIREBASE_SA) return; const T = await fsGet(env, 'pushtok'), C = pushCfg(T); if (!C.on || pushQuiet(C) || !Object.keys(T.t || {}).length) return;
  const now = new Date(Date.now() + 9 * 3600e3), D = now.toISOString().slice(0, 10), hm = now.toISOString().slice(11, 16), h = now.getUTCHours(), dow = now.getUTCDay(), dom = now.getUTCDate(), last = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
  const want = c => pushToks(T, c).length > 0, ev = [];
  const tdOn = v => v.rep === 'date' ? (Array.isArray(v.ds) && v.ds.length ? v.ds.includes(D) : !!v.date && D >= v.date && D <= (v.end || v.date)) : v.rep === 'weekly' ? (v.wk || []).map(Number).includes(dow) : v.rep === 'monthly' ? Math.min(Number(v.md) || 1, last) === dom : true;
  const bzDue = (a, tm) => { if (!a || a.on === false) return false; let hit; if (a.rep === 'weekly') hit = (a.wd || []).map(Number).includes(dow); else if (a.rep === 'monthly') hit = Number(a.md) === dom || (Number(a.md) > last && dom === last); else hit = !!a.date && a.date <= D && !a.ok;
    if (!hit || a.ok === D) return false; return !(tm && a.time && a.time > hm); };
  let X = null, BZ = null; const td = async () => X || (X = await fsGet(env, 'todo')), bz = async () => BZ || (BZ = await fsGet(env, 'bizcare'));
  if (want('todo') || want('eve')) { const x = await td(), dm = (x.dmap || {})[D] || {}, F = (x.fixed || []).filter(v => v && v.id && tdOn(v));
    if (want('todo')) F.filter(v => v.time && v.time <= hm && !dm['f:' + v.id]).forEach(v => ev.push({ id: 'todo|' + D + '|' + v.id, c: 'todo', t: '⏰ 할 시간이에요', b: String(v.t || '할 일') + ' · ' + v.time + ' 알림', go: 'todo' }));
    if (want('eve') && h >= 18) { const rest = F.filter(v => !dm['f:' + v.id]); if (rest.length) ev.push({ id: 'eve|' + D, c: 'eve', t: '📝 To Do ' + rest.length + '개가 남았어요', b: rest.slice(0, 3).map(v => v.t).join(' · ') + (rest.length > 3 ? ' 외' : ''), go: 'todo' }); } }
  if (h >= 8 && (want('rsv') || want('kt'))) { const K = ((await fsGet(env, 'kakaoorders')).orders || []).filter(o => o);
    if (want('kt')) { const m = K.filter(o => o.st === 'saved' && o.day < D); if (m.length) ev.push({ id: 'kt|' + D, c: 'kt', t: '💬 안 보낸 카톡 주문 ' + m.length + '건', b: '배송일이 지났어요 · 정리에서 확인해 주세요', go: 'kt' }); }
    if (want('rsv')) { const P = [], x = await td(), b = await bz();
      const kt = K.filter(o => o.day === D && !o.farm).length; if (kt) P.push('카톡 주문 택배 ' + kt + '건');
      try { const fm = ((await fsGet(env, 'farm0')).list || []).filter(f => f && !f.undo && f.day === D).length; if (fm) P.push('농장 택배 ' + fm + '곳'); } catch (e) {}
      try { const po = ((await fsGet(env, 'order0')).jobs || []).filter(j => j && j.due === D && j.st !== 'cancel').length; if (po) P.push('발주 입고 ' + po + '건'); } catch (e) {}
      try { const hd = (await holdKv(env)).filter(z => z.day <= D).length; if (hd) P.push('날짜 지정 택배 ' + hd + '건'); } catch (e) {}
      const al = (b.al || []).filter(a => bzDue(a, false) || (a && a.ok === D)).length; if (al) P.push('거래처 알림 ' + al + '건');
      const tdd = (x.fixed || []).filter(v => v && v.rep === 'date' && tdOn(v)).length; if (tdd) P.push('날짜로 적은 할 일 ' + tdd + '개');
      if (P.length) ev.push({ id: 'rsv|' + D, c: 'rsv', t: '📅 오늘 예약 · ' + (now.getUTCMonth() + 1) + '/' + dom, b: P.join(' · '), go: 'rsv' }); } }
  if (want('bz')) { const b = await bz(), due = (b.al || []).filter(a => a && a.id && bzDue(a, true)); if (due.length) { const B = (await fsGet(env, 'kakaobiz')).list || [];
    const nm = id => ((Array.isArray(B) ? B : []).find(z => z && z.id === id) || {}).name || '거래처';
    due.forEach(a => ev.push({ id: 'bz|' + D + '|' + a.id, c: 'bz', t: '🔔 거래처 알림 · ' + nm(a.biz), b: String(a.t || '') + (a.time ? ' · ' + a.time : ''), go: 'bz' })); } }
  if (ev.length) await pushEvs(env, ev, T);
}

