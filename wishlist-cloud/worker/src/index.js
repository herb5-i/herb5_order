// 기능 후보(wishlist) 저장 워커 — herb-order · sengif-erp 데모 앱 전용
//
// 하는 일: 기능 후보 체크 · 메모 JSON만 KV에 저장하고 돌려줘요.
// 거래처 데이터는 받지 않아요(아래 검사에서 크기 · 모양을 막고, 앱도 후보 JSON만 보내요).
//
// 주소
//   GET  /health                     → {ok:true}  (키 없이 · 살아 있는지만)
//   GET  /wish/:app                  → {app, rev, at, by, data}   (키 필요)
//   PUT  /wish/:app  {base, data, by} → {app, rev, at}            (키 필요)
//        base(마지막으로 받은 rev)가 지금 rev와 다르면 409 + 지금 값 → 앱이 합쳐서 다시 보내요
//   GET  /wish/:app/days             → 날마다 남긴 백업 날짜 목록 (키 필요)
//   GET  /wish/:app/day/:YYYY-MM-DD  → 그날 백업 (키 필요)
//
// 키: 요청 머리 X-Wish-Key (Secret WISH_KEY와 같아야 해요)
// KV(WISH): 'cur:<app>' = 지금 값 · 'day:<app>:<YYYY-MM-DD>' = 그날 처음 저장 직전 값(30일)
// KV 쓰기 아끼기: 바뀐 게 없으면 안 쓰고, 앱은 고친 뒤 2초 모아서 한 번만 보내요(무료 요금제 하루 1,000번)

const APPS = ['herb-order', 'sengif-erp'];
const MAX_BYTES = 256 * 1024;     // 후보 JSON은 보통 수십 KB예요
const MAX_STR = 4000;             // 메모 한 칸 최대 글자
const MAX_DEPTH = 8;
const MAX_NODES = 20000;
const DAY_TTL = 60 * 60 * 24 * 30;

export default {
  async fetch(req, env) {
    const cors = corsHeaders(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    try {
      const res = await route(req, env);
      for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
      return res;
    } catch (e) {
      return json({ error: 'server', msg: String((e && e.message) || e) }, 500, cors);
    }
  },
};

async function route(req, env) {
  const url = new URL(req.url);
  const p = url.pathname.replace(/\/+$/, '');

  if (p === '/health' || p === '') return json({ ok: true, apps: APPS });

  const m = p.match(/^\/wish\/([a-z0-9-]+)(?:\/(days|day)(?:\/(\d{4}-\d{2}-\d{2}))?)?$/);
  if (!m) return json({ error: 'not_found' }, 404);
  const app = m[1];
  if (!APPS.includes(app)) return json({ error: 'bad_app', apps: APPS }, 400);

  if (!env.WISH_KEY) return json({ error: 'no_server_key', msg: 'Secret WISH_KEY가 아직 없어요' }, 500);
  if (!(await keyOk(req.headers.get('X-Wish-Key') || '', env.WISH_KEY))) {
    return json({ error: 'bad_key' }, 401);
  }

  if (m[2] === 'days' && req.method === 'GET') {
    const list = await env.WISH.list({ prefix: `day:${app}:` });
    return json({ app, days: list.keys.map(k => k.name.slice(`day:${app}:`.length)).sort().reverse() });
  }
  if (m[2] === 'day' && m[3] && req.method === 'GET') {
    const v = await env.WISH.get(`day:${app}:${m[3]}`, 'json');
    return v ? json(v) : json({ error: 'not_found' }, 404);
  }
  if (m[2]) return json({ error: 'not_found' }, 404);

  if (req.method === 'GET') {
    const cur = await env.WISH.get(`cur:${app}`, 'json');
    return json(cur || { app, rev: 0, at: null, by: null, data: null });
  }

  if (req.method === 'PUT' || req.method === 'POST') {
    const len = Number(req.headers.get('Content-Length') || 0);
    if (len > MAX_BYTES) return json({ error: 'too_big' }, 413);
    const text = await req.text();
    if (text.length > MAX_BYTES) return json({ error: 'too_big' }, 413);

    let body;
    try { body = JSON.parse(text); } catch { return json({ error: 'bad_json' }, 400); }
    if (!body || typeof body !== 'object' || !('data' in body)) return json({ error: 'bad_body' }, 400);
    const bad = checkShape(body.data);
    if (bad) return json({ error: 'bad_data', msg: bad }, 400);

    const cur = (await env.WISH.get(`cur:${app}`, 'json')) || { app, rev: 0, data: null };
    const base = Number(body.base);
    if (cur.rev > 0 && base !== cur.rev) {
      // 다른 사람이 먼저 저장함 → 지금 값을 돌려주고 앱이 합쳐서 다시 보내요
      return json({ error: 'conflict', ...cur }, 409);
    }
    if (cur.rev > 0 && JSON.stringify(cur.data) === JSON.stringify(body.data)) {
      return json({ app, rev: cur.rev, at: cur.at, same: true });   // 바뀐 게 없으면 KV 쓰기 안 해요
    }

    const now = new Date();
    const day = kstDay(now);
    // 그날 첫 저장이면, 바뀌기 전 값을 하루 백업으로 남겨요(잘못 지웠을 때 되살리기용)
    if (cur.rev > 0 && cur.day !== day) {
      await env.WISH.put(`day:${app}:${cur.day || day}`, JSON.stringify(cur), { expirationTtl: DAY_TTL });
    }
    const next = {
      app,
      rev: (cur.rev || 0) + 1,
      at: now.toISOString(),
      day,
      by: cleanBy(body.by),
      data: body.data,
    };
    await env.WISH.put(`cur:${app}`, JSON.stringify(next));
    return json({ app, rev: next.rev, at: next.at });
  }

  return json({ error: 'method' }, 405);
}

// ---------- 도우미 ----------

function json(obj, status = 200, extra = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra },
  });
}

// 허용할 출처: ALLOWED_ORIGINS(쉼표로 구분). 'null'을 넣으면 파일로 연 HTML(file://)도 돼요.
function corsHeaders(req, env) {
  const origin = req.headers.get('Origin') || '';
  const list = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  const ok = list.includes('*') || list.includes(origin) ||
    list.some(o => o.endsWith(':*') && origin.startsWith(o.slice(0, -1)));
  const h = {
    'Access-Control-Allow-Methods': 'GET, PUT, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Wish-Key',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
  if (ok && origin) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

// 키 비교: 길이 · 내용이 달라도 걸리는 시간이 같게(해시끼리 비교)
async function keyOk(given, real) {
  if (!given) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(given)),
    crypto.subtle.digest('SHA-256', enc.encode(real)),
  ]);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

// 후보 JSON 모양 검사: 너무 깊거나 · 너무 많거나 · 너무 긴 글은 막아요
function checkShape(v) {
  let nodes = 0;
  const walk = (x, depth) => {
    if (++nodes > MAX_NODES) return '항목이 너무 많아요';
    if (depth > MAX_DEPTH) return '너무 깊어요';
    if (x === null || typeof x === 'number' || typeof x === 'boolean') return null;
    if (typeof x === 'string') return x.length > MAX_STR ? `글이 너무 길어요(${MAX_STR}자까지)` : null;
    if (Array.isArray(x)) {
      for (const y of x) { const r = walk(y, depth + 1); if (r) return r; }
      return null;
    }
    if (typeof x === 'object') {
      for (const [k, y] of Object.entries(x)) {
        if (k.length > 200) return '이름이 너무 길어요';
        const r = walk(y, depth + 1); if (r) return r;
      }
      return null;
    }
    return '알 수 없는 값';
  };
  return walk(v, 0);
}

function cleanBy(s) {
  return typeof s === 'string' ? s.slice(0, 40) : null;
}

function kstDay(d) {
  return new Date(d.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}
