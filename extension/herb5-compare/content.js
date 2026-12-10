// 허브아이 비교 도우미 — 화면 옆 비교 칸
// 스마트스토어 상품 화면 · 네이버 쇼핑 검색 결과 화면을 열면 오른쪽에 칸을 붙여요.
(function () {
  'use strict';
  const X = globalThis.H5X; if (!X || window.__h5xOn) return; window.__h5xOn = 1;
  const S = { key: null, page: null, kw: '', cfg: null, db: {}, open: true, editKw: false, href: '' };

  // ---------- 저장된 자료 ----------
  async function load() { const v = await X.get(['cfg', 'db', 'kwOf', 'ui']); S.cfg = Object.assign({}, X.DEF, v.cfg || {}); S.db = v.db || {}; S.kwOf = v.kwOf || {}; fixOld(); S.open = !(v.ui && v.ui.closed); }
  const ent = kw => { const k = X.norm(kw); if (!S.db[k]) S.db[k] = { q: kw, stores: {}, rank: {} }; return S.db[k]; };
  const saveDb = () => X.set({ db: S.db });

  // 예전 버전이 상품 이름 통째로 만든 긴 옵션 칩(로즈마리잎생잎허브…) → 대표 이름(로즈마리)으로
  function fixOld() { Object.keys(S.db).forEach(k => { if (X.junkName(S.db[k].q) || /상세보기/.test(k)) delete S.db[k]; }); Object.keys(S.kwOf).forEach(n => { if (X.junkName(S.kwOf[n]) || /상세보기/.test(S.kwOf[n])) delete S.kwOf[n]; });
    Object.values(S.db).forEach(e => { const nk = X.norm(X.kwOf(e.q)).slice(0, 10) || '기본'; Object.values(e.stores || {}).forEach(st => { const o = st.opts || {};
    Object.keys(o).forEach(k => { if (!X.optOld(k)) return; if (o[nk] == null || o[k] < o[nk]) o[nk] = o[k]; delete o[k]; }); if (st.base && X.optOld(st.base.k || '')) st.base.k = nk; }); }); }
  // 상품 화면 → 그 가게 옵션별 가격 기억
  function rememberProduct(p, kw) {
    const e = ent(kw), mk = X.norm(p.store); if (!mk) return;
    const opts = {};
    const kk = X.norm(kw).slice(0, 10), fix = k => (!k ? '' : /^\d/.test(k) ? k : k === kk ? k : '');   // '유기농' · '로즈마리'(다른 품목) 같은 옵션 이름은 빼요
    if (p.opts && p.opts.length) p.opts.forEach(o => { const k = fix(X.optKey(o.n)) || fix(X.optKey(p.title)); if (k && (opts[k] == null || p.price + (o.add || 0) < opts[k])) opts[k] = p.price + (o.add || 0); });
    if (!Object.keys(opts).length) { const k = fix(X.optKey(p.title)) || kk; if (k) opts[k] = p.price; }
    // 같은 가게의 같은 품목 상품이 여러 개(로즈마리 생잎 · 로즈마리 데코용)면 옵션을 합쳐요 (같은 옵션은 싼 값)
    const old = e.stores[mk]; if (old && old.src === 'page' && old.url !== p.url && Date.now() - (old.at || 0) < 20 * 3600e3) Object.entries(old.opts || {}).forEach(([k, v]) => { if (opts[k] == null || v < opts[k]) opts[k] = v; });
    e.stores[mk] = { m: p.store, o: X.isOurs(p.store, S.cfg.ours) || X.storeOf(location.href) === X.storeOf(S.cfg.home || X.HOME) ? 1 : 0, url: p.url, at: Date.now(), src: 'page', opts, base: { t: p.title.slice(0, 80), p: p.price, k: X.optKey(p.title) } };
  }
  // 검색 결과 → 가게마다 기본 가격 · 우리 순위 기억 (상품 화면에서 본 옵션 값은 그대로 둬요)
  function rememberSearch(res) {
    if (!res.q) return null; const snap = X.snapOf(res, S.cfg.ours), e = ent(res.q);
    snap.list.forEach(x => { const mk = X.norm(x.m); if (!mk) return; const old = e.stores[mk];
      if (old && old.src === 'page') { old.base = { t: x.t, p: x.p, k: x.k }; old.pos = x.pos; return; }
      if (old && old.base && old.pos && old.pos < x.pos) return;   // 한 가게 상품이 여럿이면 위에 있는 것
      e.stores[mk] = { m: x.m, o: x.o, at: Date.now(), src: 'search', pos: x.pos, opts: x.k ? { [x.k]: x.p } : {}, base: { t: x.t, p: x.p, k: x.k } }; });
    e.rank[X.day()] = snap.rank || 0; e.rankAt = Date.now(); e.rankN = snap.n;
    const days = Object.keys(e.rank).sort(); while (days.length > 60) delete e.rank[days.shift()];
    return snap;
  }

  // ---------- 계산 ----------
  function rankInfo(e) { const days = Object.keys(e.rank || {}).sort(), t = X.day(); if (!days.length) return null;
    const last = days[days.length - 1], prev = days.filter(d => d < last).pop();
    return { now: e.rank[last], prev: prev ? e.rank[prev] : null, day: last, today: last === t, at: e.rankAt, n: e.rankN }; }
  function optKeys(e, page) {
    const ours = Object.values(e.stores).find(s => s.o), cnt = {};
    Object.values(e.stores).forEach(s => Object.keys(s.opts || {}).forEach(k => { cnt[k] = (cnt[k] || 0) + 1; }));
    let keys = ours ? Object.keys(ours.opts || {}) : page && page.type === 'product' ? Object.keys(optsOfPage(page)) : [];
    keys = keys.concat(Object.keys(cnt).filter(k => cnt[k] >= 2 || !keys.length).sort((a, b) => cnt[b] - cnt[a]));   // 우리에게 없는 옵션도 다른 가게 두 곳 이상이면 칩으로
    const n = k => { const m = String(k).match(/^(\d+(?:\.\d+)?)(kg|g)?/); return m ? Number(m[1]) * (m[2] === 'kg' ? 1000 : 1) : 1e9; };
    return [...new Set(keys)].filter(Boolean).sort((a, b) => n(a) - n(b)).slice(0, 8); }
  const optsOfPage = p => { const o = {}; if (p.opts && p.opts.length) p.opts.forEach(x => { const k = X.optKey(x.n) || X.optKey(p.title); if (k && o[k] == null) o[k] = p.price + (x.add || 0); }); else { const k = X.optKey(p.title); if (k) o[k] = p.price; } return o; };
  function rowsFor(e, key) { const L = [], miss = [], unk = [];
    Object.values(e.stores).forEach(s => { const v = (s.opts || {})[key]; if (v != null) L.push({ m: s.m, v, o: s.o, url: s.url, at: s.at });
      else if (s.src === 'page' && Object.keys(s.opts || {}).some(k => /\d/.test(k))) miss.push(s.m); else unk.push(s.m); });   // 무게 · 개수를 모르는 가게는 '모름'으로
    L.sort((a, b) => b.v - a.v); return { L, miss, unk }; }

  // ---------- 비교 칸 ----------
  let host, root;
  function mount() { if (host && document.documentElement.contains(host)) return;
    host = document.createElement('div'); host.id = 'h5x-host'; host.style.cssText = 'all:initial;position:fixed;top:72px;right:12px;z-index:2147483000;';
    root = host.attachShadow({ mode: 'open' }); document.documentElement.appendChild(host);
    root.addEventListener('click', onClick); root.addEventListener('keydown', onKey); }
  const CSS = `
  :host{--bg:#fff;--ink:#18201b;--mute:#66706a;--line:#e2e6e1;--soft:#f0f2ee;--acc:#2f7d55;--acc2:#e9f4ee;--red:#c92a2a;--red2:#fdecec;--blu:#1864ab;--blu2:#e7f0fa;--hl:#fff3bf}
  @media (prefers-color-scheme:dark){:host{--bg:#181f1b;--ink:#e7ece8;--mute:#9aa59e;--line:#2b352f;--soft:#202823;--acc:#4cb57f;--acc2:#1d3328;--red:#ff6b6b;--red2:#3a1f1f;--blu:#74b0f0;--blu2:#1a2a3c;--hl:#4a4215}}
  *{box-sizing:border-box;min-width:0}
  .pn{width:340px;max-width:calc(100vw - 24px);max-height:calc(100vh - 90px);display:flex;flex-direction:column;background:var(--bg);color:var(--ink);border:1px solid var(--line);border-radius:14px;box-shadow:0 10px 30px rgba(0,0,0,.18);font:13px/1.5 'Noto Sans KR','Apple SD Gothic Neo','Malgun Gothic',system-ui,sans-serif;word-break:keep-all;overflow-wrap:anywhere}
  button{font:inherit;color:inherit;cursor:pointer}
  .hd{display:flex;align-items:center;gap:6px;padding:9px 10px;border-bottom:1px solid var(--line)}
  .hd b{font-size:13.5px;white-space:nowrap}
  .fv{color:#e8a100;font-size:15px}.fv.on{background:#fff4d6;border-color:#e8a100}
  .x{border:1px solid var(--line);background:var(--bg);border-radius:8px;width:28px;height:28px;padding:0;display:grid;place-items:center;flex:none}
  .kw{margin-left:auto;border:1px solid var(--line);background:var(--soft);border-radius:999px;padding:2px 9px;font-size:12px;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .kwi{margin-left:auto;width:150px;border:1px solid var(--acc);border-radius:8px;padding:3px 8px;font:13px inherit;background:var(--bg);color:var(--ink)}
  .bd{overflow:auto;padding:10px;display:grid;gap:10px;scrollbar-width:none}
  .bd::-webkit-scrollbar{display:none}
  .box{border:1px solid var(--line);border-radius:10px;padding:9px 10px}
  .h3{font-size:12px;color:var(--mute);margin:0 0 5px;display:flex;gap:6px;align-items:center}
  .h3 .r{margin-left:auto;font-size:11px}
  .big{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
  .big b{font-size:20px}
  .up{color:var(--red)}.dn{color:var(--blu)}.ok{color:var(--acc)}.mu{color:var(--mute)}
  .oc{display:flex;flex-wrap:wrap;gap:5px;margin:0 0 7px}
  .oc button{border:1px solid var(--line);background:var(--bg);border-radius:999px;padding:2px 10px;font-size:12px;white-space:nowrap}
  .oc button.on{background:var(--acc);border-color:var(--acc);color:#fff;font-weight:700}
  ul{list-style:none;margin:0;padding:0;display:grid;gap:1px}
  li{display:grid;grid-template-columns:18px minmax(0,1fr) auto auto;gap:6px;align-items:center;padding:4px;border-radius:6px}
  li .n{color:var(--mute);font-size:11px;text-align:right}
  li .s{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  li .p{font-weight:700;white-space:nowrap}
  li.ours{background:var(--acc2);font-weight:700}
  li.pin{margin-bottom:5px;outline:1px solid var(--acc);outline-offset:-1px}
  li.here{background:var(--hl)}
  .tg{font-size:11px;font-weight:700;border-radius:6px;padding:0 6px;white-space:nowrap;min-width:44px;text-align:center}
  .tg.up{background:var(--red2)}.tg.dn{background:var(--blu2)}.tg.us{background:var(--acc);color:#fff}.tg.eq{background:var(--soft);color:var(--mute)}
  .note{font-size:11.5px;color:var(--mute)}
  .rec{background:var(--soft);border-radius:8px;padding:7px 9px;font-size:12.5px}
  .ft{display:flex;gap:6px;padding:9px 10px;border-top:1px solid var(--line)}
  .btn{border:1px solid var(--line);background:var(--bg);border-radius:8px;padding:6px 10px;font-size:12.5px;white-space:nowrap;text-decoration:none;color:var(--ink);display:inline-flex;align-items:center;justify-content:center}
  .btn.pri{background:var(--acc);border-color:var(--acc);color:#fff;font-weight:700;flex:1}
  .tab{writing-mode:vertical-rl;border:1px solid var(--acc);background:var(--acc);color:#fff;border-radius:10px 0 0 10px;padding:10px 5px;font:700 12.5px 'Noto Sans KR','Malgun Gothic',system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.18);margin-right:-12px}
  .toast{position:absolute;left:10px;right:10px;bottom:54px;background:var(--ink);color:var(--bg);border-radius:8px;padding:7px 10px;font-size:12.5px;text-align:center}
  .empty{color:var(--mute);font-size:12.5px;padding:4px 0}
  @media (prefers-reduced-motion:no-preference){.pn{animation:in .15s ease-out}@keyframes in{from{opacity:0;transform:translateX(8px)}}}`;
  const tag = (v, us) => { if (us == null || v == null) return ''; const d = v - us; return d === 0 ? '<span class="tg eq">같아요</span>' : `<span class="tg ${d > 0 ? 'up' : 'dn'}">${X.sgn(d)}</span>`; };
  function render(msg) {
    mount(); const p = S.page, e = ent(S.kw);
    if (!S.open) { root.innerHTML = `<style>${CSS}</style><button class="tab" data-a="open" title="허브아이 비교 칸 열기">🌿 비교</button>`; return; }
    const keys = optKeys(e, p); if (!S.key || !keys.includes(S.key)) S.key = (p && p.type === 'product' && keys.find(k => k in optsOfPage(p))) || keys[0] || null;
    const { L, miss, unk } = S.key ? rowsFor(e, S.key) : { L: [], miss: [], unk: [] }, us = L.find(x => x.o), usV = us ? us.v : null;
    const here = p && p.type === 'product' && !X.isOurs(p.store, S.cfg.ours) ? L.find(x => X.norm(x.m) === X.norm(p.store)) : null;
    const rk = rankInfo(e), sUrl = 'https://search.shopping.naver.com/search/all?query=' + encodeURIComponent(S.kw);
    let h = '';
    if (p && p.type === 'product' && !X.isOurs(p.store, S.cfg.ours)) {
      h += `<div class="box"><div class="h3">이 가게 vs 허브아이</div>${!here ? `<div class="empty">${Object.keys(optsOfPage(p)).some(k => /\d/.test(k)) ? `${X.esc(p.store || '이 가게')}에는 ${X.esc(S.key || '')} 옵션이 없어요. 다른 옵션을 눌러 보세요.` : '이 상품은 무게 · 개수가 이름에 없어서 옵션끼리 비교하기 어려워요.'}</div>` : usV == null ? `<div class="empty">허브아이 ${X.esc(S.key)} 가격을 아직 몰라요. 우리 상품 화면을 한 번 열어 주세요.</div>`
        : `<div class="big"><b>${here.v > usV ? '우리가 ' + X.won(here.v - usV) + ' 싸요' : here.v < usV ? '우리가 ' + X.won(usV - here.v) + ' 비싸요' : '가격이 같아요'}</b></div><div class="note">${X.esc(here.m)} ${X.won(here.v)} · 허브아이 ${X.won(usV)} (${X.esc(S.key)})</div>`}</div>`; }
    h += `<div class="box"><div class="h3">네이버 쇼핑 순위<span class="r">광고 빼고 · 첫 화면</span></div>${rk ? (() => { const d = rk.prev ? rk.prev - rk.now : 0;
      return rk.now ? `<div class="big"><b>${rk.now}등</b>${rk.prev && rk.now ? `<span class="${d > 0 ? 'ok' : d < 0 ? 'up' : 'mu'}">${d > 0 ? '▲ ' + d + ' 올랐어요' : d < 0 ? '▼ ' + (-d) + ' 내려갔어요' : '전과 같아요'}</span>` : ''}</div><div class="note">${rk.today ? '오늘' : rk.day.slice(5).replace('-', '/')} ${X.hm(rk.at)}에 본 검색 결과</div>`
        : `<div class="empty">첫 화면(${rk.n || 40}개)에 허브아이가 없어요 · ${rk.today ? '오늘' : rk.day.slice(5).replace('-', '/')}</div>`; })() : `<div class="empty">‘${X.esc(S.kw)}’ 검색 결과를 열면 순위를 세요.</div>`}</div>`;
    h += `<div class="box"><div class="h3">옵션별 가격 비교</div>${keys.length ? `<div class="oc">${keys.map(k => `<button data-k="${X.esc(k)}" class="${k === S.key ? 'on' : ''}">${X.esc(k)}</button>`).join('')}</div>` : ''}
      ${L.length ? `<ul>${(us ? [us].concat(L.filter(x => x !== us)) : L).map((x, i) => `<li class="${x.o ? 'ours pin' : ''}${here && x === here ? ' here' : ''}"><span class="n">${x.o ? '📌' : us ? i : i + 1}</span><span class="s" title="${X.esc(x.m)}">${X.esc(x.m)}${here && x === here ? ' · 이 가게' : ''}</span><span class="p">${X.won(x.v)}</span>${x.o ? '<span class="tg us">우리</span>' : tag(x.v, usV) || '<span></span>'}</li>`).join('')}</ul>
        <div class="note" style="margin-top:5px">${us ? '우리는 맨 위 고정 · ' : ''}다른 가게는 비싼 곳부터 · ${X.esc(S.key)} 옵션끼리${miss.length ? ` · 이 옵션이 없는 곳: ${X.esc(miss.slice(0, 5).join(', '))}${miss.length > 5 ? ' 외 ' + (miss.length - 5) : ''}` : ''}${unk.length ? ` · ${X.esc(S.key)} 가격 모름 ${unk.length}곳(그 가게 상품 화면을 열면 알아요)` : ''}</div>`
        : `<div class="empty">아직 모은 가격이 없어요. ‘${X.esc(S.kw)}’ 검색 결과나 다른 가게 상품 화면을 열면 저절로 모여요.</div>`}</div>`;
    const others = L.filter(x => !x.o).map(x => x.v), med = X.median(others);
    if (med != null && usV != null) h += `<div class="rec">💡 다른 가게 가운데 값 <b>${X.won(med)}</b> · 우리 <b>${X.won(usV)}</b> → ${usV > med ? `<span class="up">가운데보다 ${X.won(usV - med)} 비싸요</span>` : usV < med ? `<span class="dn">가운데보다 ${X.won(med - usV)} 싸요</span>` : '딱 가운데예요'}</div>`;
    root.innerHTML = `<style>${CSS}</style><div class="pn" role="complementary" aria-label="허브아이 비교">
      <div class="hd"><button class="x" data-a="close" title="칸 접기" aria-label="칸 접기">›</button><b>허브아이 비교</b>${p && p.type === 'product' ? `<button class="x fv${S.isFav ? ' on' : ''}" data-a="fav" title="${S.isFav ? '즐겨찾기에서 빼기' : '즐겨찾기에 넣기 (한꺼번에 가져오기)'}" aria-label="즐겨찾기">${S.isFav ? '★' : '☆'}</button>` : ''}${S.editKw ? `<input class="kwi" value="${X.esc(S.kw)}" aria-label="검색어 바꾸기">` : `<button class="kw" data-a="kw" title="눌러서 검색어 바꾸기">‘${X.esc(S.kw)}’ ✎</button>`}</div>
      <div class="bd">${h}</div>
      <div class="ft"><button class="btn pri" data-a="rec" ${L.length ? '' : 'disabled'}>💾 기록하기</button>${p && p.type === 'search' ? '' : `<a class="btn" href="${sUrl}" target="_blank" rel="noopener">검색 결과 열기</a>`}</div>
      ${msg ? `<div class="toast" role="status">${X.esc(msg)}</div>` : ''}</div>`;
    if (S.editKw) { const i = root.querySelector('.kwi'); i.focus(); i.select(); }
    if (msg) setTimeout(() => { const t = root.querySelector('.toast'); if (t) t.remove(); }, 2600);
  }
  async function onClick(ev) { const b = ev.target.closest('[data-a],[data-k]'); if (!b) return;
    if (b.dataset.k != null) { S.key = b.dataset.k; render(); return; }
    const a = b.dataset.a;
    if (a === 'close' || a === 'open') { S.open = a === 'open'; await X.set({ ui: { closed: !S.open } }); render(); return; }
    if (a === 'kw') { S.editKw = true; render(); return; }
    if (a === 'fav') { favToggle(); return; }
    if (a === 'rec') { const e = ent(S.kw), { L } = rowsFor(e, S.key), rk = rankInfo(e);
      const { hist } = await X.get('hist'); const H = Array.isArray(hist) ? hist : [];
      H.push({ at: Date.now(), kw: S.kw, k: S.key, rank: rk && rk.today ? rk.now : null, list: L.slice(0, 30).map(x => ({ m: x.m, p: x.v, o: x.o })) });
      while (H.length > X.MAX_HIST) H.shift(); await X.set({ hist: H });
      render(`기록했어요 · ${X.hm(Date.now())} · ${S.kw} ${S.key} ${L.length}곳`); } }
  async function onKey(ev) { const i = ev.target.closest && ev.target.closest('.kwi'); if (!i) return;
    if (ev.key === 'Escape') { S.editKw = false; render(); }
    if (ev.key === 'Enter') { const v = i.value.trim(); S.editKw = false; if (v && v !== S.kw) { S.kw = v; S.key = null; if (S.page && S.page.no) { S.kwOf[S.page.no] = v; await X.set({ kwOf: S.kwOf }); }
        if (S.page && S.page.type === 'product' && S.page.ok) { rememberProduct(S.page, v); await saveDb(); } } render(); } }

  // 검색 결과 상품 칸에 '우리보다 +1,600' 꼬리표
  function badges() { const e = ent(S.kw), ours = Object.values(e.stores).find(s => s.o);
    X.cards(document).forEach(({ el, info }) => { let b = el.querySelector(':scope > .h5x-tag'); if (b) b.remove(); if (!info.price || info.ad) return;
      const isUs = X.isOurs(info.mall, S.cfg.ours), k = X.optKey(info.title), uv = ours && k ? (ours.opts || {})[k] : null;
      if (!isUs && uv == null) return; const d = isUs ? 0 : info.price - uv;
      b = document.createElement('span'); b.className = 'h5x-tag';
      b.textContent = isUs ? '🌿 우리' : d === 0 ? '허브아이와 같아요' : (d > 0 ? '우리보다 +' : '우리보다 −') + Math.abs(d).toLocaleString('ko-KR');
      b.style.cssText = `display:inline-block;margin:4px 0 0;padding:1px 7px;border-radius:6px;font:700 11.5px/1.6 'Noto Sans KR','Malgun Gothic',sans-serif;${isUs ? 'background:#2f7d55;color:#fff' : d > 0 ? 'background:#fdecec;color:#c92a2a' : d < 0 ? 'background:#e7f0fa;color:#1864ab' : 'background:#f0f2ee;color:#66706a'}`;
      el.appendChild(b); }); }

  // ---------- 화면 읽기 ----------
  // 즐겨찾기 한꺼번에 가져오기: 뒤에서 연 탭이면 읽은 결과를 알려 줘요 (그 탭은 다 읽으면 닫혀요)
  const tell = res => { try { chrome.runtime.sendMessage({ t: 'h5x-read', url: location.href, res }); } catch (e) {} };
  async function favToggle() { const p = S.page; if (!p || p.type !== 'product') return; const { fav } = await X.get('fav'); const F = Array.isArray(fav) ? fav : [], u = X.favUrl(location.href), i = F.findIndex(f => f.url === u);
    if (i >= 0) F.splice(i, 1); else F.push({ url: u, name: p.store || '', title: (p.title || '').slice(0, 80), add: Date.now(), last: p.ok ? { at: Date.now(), ok: true, price: p.price, n: Object.keys(optsOfPage(p)).length } : null });
    await X.set({ fav: F }); S.isFav = i < 0; render(i >= 0 ? '즐겨찾기에서 뺐어요' : '즐겨찾기에 넣었어요 ⭐'); }
  async function run() {
    const type = X.pageType(location); S.href = location.href;
    if (!type) { if (host) { host.remove(); host = null; } return; }
    await load(); { const { fav, favRun } = await X.get(['fav', 'favRun']); S.isFav = (fav || []).some(f => f.url === X.favUrl(location.href)); S.favOn = !!(favRun && favRun.on); }
    let diag = { at: Date.now(), type, host: location.hostname };
    if (type === 'store') {   // 가게 화면: 상품 목록만 읽어요 (비교 칸은 안 붙여요)
      if (host) { host.remove(); host = null; }
      if (!S.storeScrolled) { S.storeScrolled = 1; try { window.scrollTo(0, document.body.scrollHeight); setTimeout(() => window.scrollTo(0, 0), 600); } catch (e) {} }
      const r = X.readStore(document, location); S.page = r; diag = Object.assign(diag, { via: 'store', ok: r.ok, n: r.list.length });
      if (!r.ok) { diag.pg = Object.assign(X.diagPage(document), { a: document.links.length, pa: document.querySelectorAll('a[href*="/products/"]').length, pa1: [...document.querySelectorAll('a[href*="/products/"]')].slice(0, 3).map(x => x.getAttribute('href').slice(0, 80)), t: document.title.slice(0, 40), u: location.pathname.slice(0, 60) }); await X.set({ diag });
        if ((S.retry = S.retryHref === location.href ? (S.retry || 0) + 1 : 1) <= 6) { S.retryHref = location.href; again(1500); } else tell({ ok: false, type, why: '가게 상품 목록을 못 읽었어요', diag }); return; }
      if (S.storeTold !== location.href) { S.storeTold = location.href; await X.set({ diag }); setTimeout(() => { const r2 = X.readStore(document, location); tell({ ok: true, type, id: r2.id, name: r2.name, q: r2.q, list: r2.list.slice(0, 200) }); }, 1200); }
      return; }
    if (type === 'product') { const p = X.readProduct(document, location); S.page = p; diag = Object.assign(diag, { via: p.via, ok: p.ok, title: !!p.title, price: p.price != null, store: !!p.store, opts: (p.opts || []).length });
      if (!p.ok) { diag.pg = X.diagPage(document); await X.set({ diag });   // 화면이 늦게 그려질 수 있어서 1.5초마다 6번까지 다시 읽어요
        if ((S.retry = S.retryHref === location.href ? (S.retry || 0) + 1 : 1) <= 6) { S.retryHref = location.href; again(1500); } else tell({ ok: false, type, diag }); return; }
      if (!(p.opts && p.opts.length) && p.no && S.apiNo !== p.no) { S.apiNo = p.no; const ap = await X.apiProduct(document, location, p.no); diag.api = { ch: ap.ch, st: ap.tried, n: (ap.opts || []).length }; if (ap.opts && ap.opts.length) { p.opts = ap.opts; S.apiOpts = ap.opts; diag.opts = ap.opts.length; } }
      else if (!(p.opts && p.opts.length) && S.apiNo === p.no && S.apiOpts) p.opts = S.apiOpts;
      if (!(p.opts && p.opts.length)) diag.pg = Object.assign(X.diagPage(document), diag.pg || {});
      S.kw = S.kwOf[p.no] || X.kwOf(p.title); if (S.cfg.auto !== false || S.favOn) { rememberProduct(p, S.kw); await saveDb(); }
      tell({ ok: true, type, store: p.store, title: p.title.slice(0, 80), price: p.price, kw: S.kw, opts: optsOfPage(p) }); }
    else { const r = X.readSearch(document, location); S.page = r; S.kw = r.q; diag = Object.assign(diag, { via: r.via, ok: r.ok, n: r.list.length, ads: r.list.filter(x => x.ad).length });
      if (!r.ok || !r.q) { diag.pg = X.diagPage(document); await X.set({ diag });
        if ((S.retry = S.retryHref === location.href ? (S.retry || 0) + 1 : 1) <= 6) { S.retryHref = location.href; again(1500); } else tell({ ok: false, type, diag }); return; }
      if (S.cfg.auto !== false || S.favOn) { const sn = rememberSearch(r); diag.rank = sn && sn.rank; await saveDb(); }
      badges(); tell({ ok: true, type, kw: r.q, rank: diag.rank || 0, n: r.list.length }); }
    await X.set({ diag }); if (S.cfg.open === false && !host) return; render();
  }
  // 스마트스토어는 화면이 바뀌어도 주소만 바뀌어서, 주소가 바뀌면 다시 읽어요 · 검색 결과는 내려 보며 더 생기니 그때도
  let tm; const again = (ms = 900) => { clearTimeout(tm); tm = setTimeout(run, ms); };
  setInterval(() => { if (location.href !== S.href) again(600); }, 800);
  new MutationObserver(m => { if (X.pageType(location) === 'search' && m.some(r => r.addedNodes.length && ![...r.addedNodes].every(n => n.nodeType === 1 && n.classList && n.classList.contains('h5x-tag')))) again(1200); })
    .observe(document.documentElement, { childList: true, subtree: true });
  chrome.storage && chrome.storage.onChanged && chrome.storage.onChanged.addListener((ch, ar) => { if (ar === 'local' && ch.cfg) run(); });
  // 작은 창에서 [☆ 넣기]를 누르면 ★도 같이 바뀌어요
  chrome.storage && chrome.storage.onChanged && chrome.storage.onChanged.addListener((ch, ar) => { if (ar !== 'local' || !ch.fav) return; const f = (ch.fav.newValue || []).some(x => x.url === X.favUrl(location.href)); if (f !== !!S.isFav) { S.isFav = f; if (host) render(); } });
  // 작은 창이 '지금 화면'을 물어보면 알려 줘요
  chrome.runtime && chrome.runtime.onMessage && chrome.runtime.onMessage.addListener((m, sd, reply) => { if (!m || m.t !== 'h5x-info') return; const p = S.page;
    if (p && p.type === 'store') { reply({ type: 'store', ok: !!p.ok, id: p.id, store: p.name || p.id, n: p.list.length }); return; }
    reply(p ? { type: X.pageType(location), ok: !!p.ok, store: p.store || '', title: (p.title || '').slice(0, 80), price: p.price, n: p.type === 'product' && p.ok ? Object.keys(optsOfPage(p)).length : 0, q: p.q || '' } : { type: X.pageType(location), ok: false }); });
  run();
})();
