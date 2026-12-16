// 허브다섯메 ERP 전용 Cloudflare 워커 (허브아이 중계 서버 herb5-cafe24와 따로예요)
// - 지금 하는 일: ERP 홈 맨 위 '개선 메모' 칸의 메모 모으기 (KV MEMO의 'list')
// - 허브아이 로그인 없이 써요 (ERP가 로그인 없이 열려서) · 이름은 손으로 적고, 지우기는 적은 기기에서만
// - Claude 읽기 주소: /memo/read?k=… (키는 KV 'readkey' · 처음 부르면 저절로 만들어요 → Cloudflare 화면 KV에서 볼 수 있어요)
// - 처리 내용은 저장소 맨 위 fb_notes_erp.json (사이트가 바로 읽어요)
// 배포: Claude가 Cloudflare API로 올려요 (이름 herb5-erp · KV herb5-erp-memo)
const ORIGINS = ['https://herb5-i.github.io'];
const MAX = 500;
const TABN = { home: '오늘', sale: '판매', order: '발주', data: '판매데이터', prod: '제품통계', pay: '결제', recv: '미수금명세서', ana: '매출분석', ship: '출고율', user: '사용자', notice: '공지사항', more: '더보기' };   // 메모는 탭마다 따로 (예전 메모 = 오늘)

export default {
  async fetch(req, env) {
    const url = new URL(req.url), o = req.headers.get('Origin') || '';
    const cors = { 'Access-Control-Allow-Origin': ORIGINS.includes(o) || /^http:\/\/localhost(:\d+)?$/.test(o) ? o : ORIGINS[0], 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Vary': 'Origin' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const json = (d, s) => new Response(JSON.stringify(d), { status: s || 200, headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, cors) });
    try {
      const p = url.pathname.replace(/\/+$/, '') || '/';
      if (p === '/') return json({ ok: true, name: '허브다섯메 ERP' });
      if (p === '/memo/read' && req.method === 'GET') return read(env, url.searchParams.get('k'));
      if (p === '/memo' && req.method === 'GET') return json({ site: 'erp', list: view(await get(env), await hash(url.searchParams.get('dev'))) });
      if (req.method !== 'POST') return json({ message: '찾지 못한 주소예요' }, 404);
      if (!ORIGINS.includes(o) && !/^http:\/\/localhost(:\d+)?$/.test(o)) return json({ message: '허브다섯메 ERP 화면에서만 적을 수 있어요' }, 403);
      const b = await req.json().catch(() => ({})), dev = await hash(b.dev);
      if (!dev) return json({ message: '기기 번호가 없어요. 화면을 새로 고쳐 주세요' }, 400);
      const ip = req.headers.get('CF-Connecting-IP') || '', rk = 'rl:' + (await hash(ip)), n = +(await env.MEMO.get(rk) || 0);
      if (n >= 30) return json({ message: '잠깐 쉬었다가 다시 적어 주세요 (1시간에 30번까지)' }, 429);
      await env.MEMO.put(rk, String(n + 1), { expirationTtl: 3600 });
      const L = await get(env), by = String(b.by || '').trim().slice(0, 20) || '이름 없음', now = new Date().toISOString();
      if (p === '/memo') {
        const text = String(b.text || '').trim().slice(0, 1000); if (!text) return json({ message: '메모를 적어 주세요' }, 400);
        const no = L.reduce((m, x) => Math.max(m, x.no || 0), 0) + 1;
        L.push({ id: 'e' + Date.now().toString(36), no, text, by, at: now, st: 'new', voice: !!b.voice, tab: TABN[b.tab] ? b.tab : 'home', dev });
        const out = L.slice(-MAX); await put(env, out); return json({ ok: true, no, list: view(out, dev) });
      }
      const x = L.find(v => v.id === b.id); if (!x) return json({ message: '메모를 찾지 못했어요' }, 404);
      if (p === '/memo/cm') {
        const t = String(b.text || '').trim().slice(0, 1000); if (!t) return json({ message: '의견을 적어 주세요' }, 400);
        x.cm = (x.cm || []).concat([{ by, at: now, t }]).slice(-50); await put(env, L); return json({ ok: true, list: view(L, dev) });
      }
      if (p === '/memo/del') {
        if (x.dev !== dev) return json({ message: '메모를 적은 기기에서만 지울 수 있어요' }, 403);
        L.splice(L.indexOf(x), 1); await put(env, L); return json({ ok: true, list: view(L, dev) });
      }
      return json({ message: '찾지 못한 주소예요' }, 404);
    } catch (e) { return json({ message: '잠시 뒤 다시 해 주세요 (' + (e && e.message || e) + ')' }, 500); }
  }
};

const get = async env => JSON.parse((await env.MEMO.get('list')) || '[]');
const put = (env, L) => env.MEMO.put('list', JSON.stringify(L));
const view = (L, dev) => L.map(x => { const y = Object.assign({}, x); delete y.dev; y.me = !!dev && x.dev === dev; return y; });   // 기기 번호는 밖으로 안 보내요
async function hash(s) { s = String(s || ''); if (!s) return ''; const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('erp|' + s)); return [...new Uint8Array(d)].slice(0, 12).map(v => v.toString(16).padStart(2, '0')).join(''); }
const kst = iso => new Date(new Date(iso).getTime() + 9 * 3600e3).toISOString().replace('T', ' ').slice(0, 16);
async function read(env, k) {
  const head = { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
  let key = await env.MEMO.get('readkey');
  if (!key) { const b = new Uint8Array(18); crypto.getRandomValues(b); key = [...b].map(v => v.toString(16).padStart(2, '0')).join(''); await env.MEMO.put('readkey', key); }
  if (!k || k !== key) return new Response('주소가 맞지 않아요', { status: 403, headers: head });
  const L = (await get(env)).slice().reverse();
  const one = x => `#${x.no} [${TABN[x.tab] || '오늘'} 탭] ${kst(x.at)} · ${x.by}${x.voice ? ' · 음성' : ''}\n${x.text}\n` + (x.cm || []).map(c => `  └ 이어서 의견 · ${kst(c.at)} · ${c.by}\n    ${c.t}\n`).join('');
  return new Response(`허브다섯메 ERP 개선 메모 · 총 ${L.length}건 · ${kst(new Date().toISOString())} 기준 (한국 시간 · 처리 내용은 fb_notes_erp.json)\n\n` + (L.length ? L.map(one).join('\n') : '아직 메모가 없어요\n'), { headers: head });
}
