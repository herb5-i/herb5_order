// 허브아이 비교 도우미 — 크롬 위 아이콘을 누르면 뜨는 작은 창 (⭐ 즐겨찾기 · 🌿 판매중 · ⚙ 설정)
(async function () {
  'use strict';
  const X = globalThis.H5X, $ = id => document.getElementById(id);
  const toast = m => { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('on'), 2200); };
  // 한 번 더 눌러야 하는 버튼: 글자는 그대로 두고 빨갛게만 (사이트 규칙과 같아요)
  const arm = (b, msg) => { if (b.classList.contains('arm')) { b.classList.remove('arm'); return true; } document.querySelectorAll('.arm').forEach(x => x.classList.remove('arm')); b.classList.add('arm'); toast(msg); setTimeout(() => b.classList.remove('arm'), 3000); return false; };
  const send = m => new Promise(r => { try { chrome.runtime.sendMessage(m, x => { void chrome.runtime.lastError; r(x); }); } catch (e) { r(null); } });
  const when = t => { if (!t) return ''; const d = X.day(t); return (d === X.day() ? '오늘' : d.slice(5).replace('-', '/')) + ' ' + X.hm(t); };
  const typeOf = u => { try { return X.pageType(new URL(u)); } catch (e) { return ''; } };
  const label = f => { if (f.name) return f.name; try { const x = new URL(f.url); return typeOf(f.url) === 'search' ? '검색 ‘' + (x.searchParams.get('query') || '') + '’' : x.pathname.split('/').filter(Boolean)[0] || x.hostname; } catch (e) { return f.url; } };
  $('ver').textContent = 'v' + X.VER;

  // ---------- 메뉴 칸 ----------
  let TAB = 'fav'; try { TAB = localStorage.getItem('h5x_tab') || 'fav'; } catch (e) {} if (!['fav', 'sell', 'set'].includes(TAB)) TAB = 'fav';
  const tabSet = t => { TAB = t; document.querySelectorAll('[data-tab]').forEach(b => { b.classList.toggle('on', b.dataset.tab === t); b.setAttribute('aria-selected', b.dataset.tab === t); }); document.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.id === 'p-' + t)); try { localStorage.setItem('h5x_tab', t); } catch (e) {} };
  document.querySelector('.tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) tabSet(b.dataset.tab); };
  tabSet(TAB);

  // ---------- 지금 화면 (지금 보고 있는 탭) ----------
  let CUR = null, HOME = X.HOME, SELL = null; // {url, type, info}
  async function curLoad() {
    let tab = null; try { [tab] = await chrome.tabs.query({ active: true, currentWindow: true }); } catch (e) {}
    const url = tab && tab.url || '', type = typeOf(url); let info = null;
    if (type && tab.id != null) info = await new Promise(r => { try { chrome.tabs.sendMessage(tab.id, { t: 'h5x-info' }, x => { void chrome.runtime.lastError; r(x || null); }); } catch (e) { r(null); } });
    CUR = { url, type, info, fu: type ? X.favUrl(url) : '' };
  }
  function nowHtml(F) {
    if (!CUR || !CUR.type) return '<span><b>쇼핑 화면이 아니에요</b><small>스마트스토어 상품이나 네이버 쇼핑 검색을 열고 눌러 주세요</small></span>';
    const I = CUR.info || {}, isF = F.some(f => f.url === CUR.fu);
    if (CUR.type === 'store') { const id = X.storeOf(CUR.url), nm = X.esc(I.store || id);
      if (id === X.storeOf(HOME)) return `<span><b>${nm}</b><small>우리 가게 · 기준 가게예요</small></span><span class="tg">기준</span>`;
      return `<span><b>${nm}</b><small>지금 보는 가게 · ${X.esc(CUR.fu.replace(/^https:\/\//, ''))}</small></span><button class="star${isF ? ' on' : ''}" id="star">${isF ? '★ 넣었어요' : '☆ 가게 넣기'}</button>`; }
    const t = CUR.type === 'search' ? `검색 ‘${X.esc(I.q || '')}’` : X.esc([I.store, I.title].filter(Boolean).join(' · ') || '상품 화면');
    const s = CUR.type === 'search' ? '지금 보는 쇼핑 검색 결과' : I.ok ? `지금 보는 상품 · ${I.price != null ? X.won(I.price) : '가격 —'}` : '지금 보는 상품 화면';
    return `<span><b>${t}</b><small>${s}</small></span><button class="star${isF ? ' on' : ''}" id="star">${isF ? '★ 넣었어요' : '☆ 넣기'}</button>`;
  }
  async function starToggle() {
    if (!CUR || !CUR.type) return; const { fav } = await X.get('fav'); const F = Array.isArray(fav) ? fav : [], i = F.findIndex(f => f.url === CUR.fu), I = CUR.info || {};
    if (i >= 0) F.splice(i, 1);
    else if (CUR.type === 'store') { if (X.storeOf(CUR.url) === X.storeOf(HOME)) return; F.push({ url: CUR.fu, name: I.store || X.storeOf(CUR.url), title: '스마트스토어 가게', add: Date.now(), last: null }); }
    else F.push({ url: CUR.fu, name: CUR.type === 'search' ? (I.q ? '검색 ‘' + I.q + '’' : '') : I.store || '', title: CUR.type === 'search' ? '네이버 쇼핑 검색 결과' : I.title || '', add: Date.now(),
      last: I.ok ? (CUR.type === 'search' ? null : { at: Date.now(), ok: true, type: 'product', price: I.price, n: I.n || 0 }) : null });
    await X.set({ fav: F }); toast(i >= 0 ? '즐겨찾기에서 뺐어요' : CUR.type === 'store' ? '비교할 가게에 넣었어요 ⭐' : '즐겨찾기에 넣었어요 ⭐');
  }

  // ---------- 즐겨찾기 ----------
  async function drawFav() {
    const v = await X.get(['fav', 'favRun', 'cfg']), F = Array.isArray(v.fav) ? v.fav : [], cfg = Object.assign({}, X.DEF, v.cfg || {});
    let R = v.favRun || null; if (R && R.on && Date.now() - (R.at || 0) > 60e3) R = Object.assign({}, R, { on: false, stopped: true }); // 크롬이 일꾼을 쉬게 해서 멈춘 경우
    const on = !!(R && R.on);
    HOME = X.storeHome(cfg.home || X.HOME) || X.HOME;
    $('favn').textContent = F.length || ''; $('favh').textContent = F.length ? F.length + '곳 · 줄을 누르면 열려요' : '';
    $('now').innerHTML = nowHtml(F);
    $('runbox').innerHTML = on ? `<div class="run"><div class="t"><b>읽는 중 ${Math.min(R.done + 1, R.total)} / ${R.total}</b><span>${X.esc(R.now || '')}</span><button class="stop" id="stop">멈추기</button></div><div class="bar"><i style="width:${R.total ? Math.round(R.done / R.total * 100) : 0}%"></i></div>${R.sub ? `<div class="sub">${X.esc(R.sub)}</div>` : ''}${SELL && SELL.list && SELL.list.length && R.done > 0 ? `<div class="sub">✓ 허브아이 품목 ${SELL.list.length}개 읽음 (기준)</div>` : ''}</div>`
      : `<button class="go" id="go"${F.length ? '' : ' disabled'}>▶ 전부 가져오기${F.length ? ' · ' + Math.min(F.length, 50) + '곳' : ''}</button><div class="note">허브아이 품목을 먼저 읽고, 가게마다 같은 품목을 찾아요</div>${R && R.end ? `<div class="done">${R.stopped ? '멈췄어요' : '마지막 가져오기'} ${when(R.end)} · ${R.total}곳 중 ${R.good || 0}곳 읽었어요</div>` : ''}`;
    $('favl').innerHTML = F.length ? F.map((f, i) => {
      const L = f.last, w = on && R.now && R.now === (f.name || f.title || f.url);
      const p = w ? '<div class="p rd">읽는 중…</div>' : !L ? '<div class="p no">아직 안<br>가져왔어요</div>' : !L.ok ? `<div class="p bad">못 읽음<small>${when(L.at)}</small></div>`
        : L.type === 'store' ? `<div class="p">품목 ${L.n || 0}개<small>${when(L.at)}</small></div>` : L.type === 'search' ? `<div class="p">${L.rank ? '우리 ' + L.rank + '등' : '순위 밖'}<small>${when(L.at)}</small></div>` : `<div class="p">${L.price != null ? X.won(L.price) : '가격 —'}<small>${when(L.at)}</small></div>`;
      const us = typeOf(f.url) === 'product' && f.name && X.isOurs(f.name, cfg.ours);
      return `<li class="${w ? 'wait' : ''}" data-open="${i}" title="${L && !L.ok ? X.esc(L.why || '') : '눌러서 열기'}"><span class="n"><b>${X.esc(label(f))}${us ? '<span class="us">우리</span>' : ''}${typeOf(f.url) === 'store' ? '<span class="tg">가게</span>' : ''}</b><small>${X.esc(typeOf(f.url) === 'store' ? f.url.replace(/^https:\/\//, '') : f.title || f.url)}</small></span>${p}<button class="x" data-del="${i}" title="즐겨찾기에서 빼기" aria-label="즐겨찾기에서 빼기">✕</button></li>`;
    }).join('') : '<div class="empty">아직 없어요.<br>스마트스토어 상품 화면에서 [☆ 넣기]를 눌러 주세요.</div>';
  }
  $('p-fav').onclick = async e => {
    const t = e.target;
    if (t.closest('#star')) { await starToggle(); return; }
    if (t.closest('#go')) { const { fav } = await X.get('fav'); if (!(fav || []).length) return; await send({ t: 'fav-run' }); toast('하나씩 뒤에서 열어 읽어요 · 창을 닫아도 돼요'); return; }
    if (t.closest('#stop')) { await send({ t: 'fav-stop' }); toast('지금 것만 읽고 멈춰요'); return; }
    const d = t.closest('[data-del]'); if (d) { if (!arm(d, '한 번 더 누르면 즐겨찾기에서 빼요')) return; const { fav } = await X.get('fav'); const F = fav || []; F.splice(+d.dataset.del, 1); await X.set({ fav: F }); toast('뺐어요'); return; }
    const o = t.closest('[data-open]'); if (o) { const { fav } = await X.get('fav'); const f = (fav || [])[+o.dataset.open]; if (f) chrome.tabs.create({ url: f.url }); }
  };
  // 크롬 북마크 폴더에서 넣기
  let BM = [];
  $('bmo').onclick = async () => {
    const box = $('bm'); if (!box.classList.toggle('on')) return;
    if (!chrome.bookmarks) { box.innerHTML = '<span class="mu">북마크를 읽을 수 없어요</span>'; return; }
    const tree = await chrome.bookmarks.getTree(); BM = [];
    const walk = (n, path) => { if (!n.children) return; const urls = []; const all = c => c.forEach(k => { if (k.url) urls.push(k.url); if (k.children) all(k.children); }); all(n.children);
      const ok = urls.filter(X.favOk); if (path && ok.length) BM.push({ name: path, urls: ok }); n.children.forEach(c => c.children && walk(c, path ? path + ' › ' + c.title : c.title)); };
    tree.forEach(t => walk(t, ''));
    $('bmf').innerHTML = BM.length ? BM.map((b, i) => `<option value="${i}">${X.esc(b.name)} (${b.urls.length})</option>`).join('') : '<option>쇼핑 북마크가 없어요</option>';
    $('bmgo').disabled = !BM.length;
  };
  $('bmgo').onclick = async () => { const b = BM[+$('bmf').value]; if (!b) return; const { fav } = await X.get('fav'); const F = Array.isArray(fav) ? fav : []; let n = 0;
    b.urls.forEach(raw => { const u = X.favUrl(raw); if (!F.some(f => f.url === u)) { F.push({ url: u, name: '', title: '', add: Date.now(), last: null }); n++; } });
    await X.set({ fav: F }); toast(n ? `${n}개 넣었어요` : '이미 다 들어 있어요'); $('bm').classList.remove('on'); };

  // ---------- 검색어 · 설정 ----------
  async function draw() {
    const v = await X.get(['cfg', 'db', 'hist', 'diag']), cfg = Object.assign({}, X.DEF, v.cfg || {}), db = v.db || {}, H = v.hist || [], d = v.diag;
    $('ours').value = (cfg.ours || []).join(', '); $('auto').checked = cfg.auto !== false; $('open').checked = cfg.open !== false;
    $('dg').textContent = !d || Date.now() - d.at > 10 * 60e3 ? '최근 10분 안에 읽은 화면이 없어요.' : d.ok ? (d.type === 'product' ? `상품 화면을 읽었어요 · 옵션 ${d.opts || 0}개` : `검색 결과를 읽었어요 · 상품 ${d.n}개${d.rank ? ' · 허브아이 ' + d.rank + '등' : ''}`) : '이 화면을 읽지 못했어요. 아래 [진단 정보 복사]를 눌러 보내 주세요.';
    // 🌿 판매중: 기준 가게(허브아이) 품목 — 체크한 것만 다른 가게에서 찾아요
    const sv = await X.get(['sell', 'fav']), S2 = sv.sell || {}, off = cfg.selloff || [], home = X.storeHome(cfg.home || X.HOME) || X.HOME; SELL = S2;
    $('home').innerHTML = `<span><b>${X.esc(S2.name || '허브아이')}</b><small>${X.esc(home.replace(/^https:\/\//, ''))}${S2.at ? ' · ' + when(S2.at) + ' 읽음' : ' · 아직 안 읽었어요'}</small></span><button class="btn" id="hopen">열기</button>`;
    const G = {}; (S2.list || []).forEach(x => { if (!x.kw || x.so || X.junkName(x.kw) || /상세보기/.test(x.kw)) return; (G[x.kw] = G[x.kw] || []).push(x); });
    const ks = Object.keys(G);
    $('kwn').textContent = ks.length || '';
    $('kws').innerHTML = ks.length ? ks.map(k => { const L = G[k], x = L[0], e = db[X.norm(k)], days = Object.keys((e && e.rank) || {}).sort(), r = days.length ? e.rank[days[days.length - 1]] : null, on = !off.includes(k);
      const op = Object.entries(x.opts || {}).filter(([o]) => !X.optOld(o)).slice(0, 3).map(([o, p]) => o + ' ' + X.won(p)).join(' · ') || (x.price ? X.won(x.price) : '옵션 가격은 [전부 가져오기] 때 읽어요');
      return `<li class="${on ? '' : 'off'}"><input type="checkbox" data-kw="${X.esc(k)}"${on ? ' checked' : ''} aria-label="${X.esc(k)} 찾기"><span class="n"><b>${X.esc(k)}${L.length > 1 ? ` <span class="tg">상품 ${L.length}개</span>` : ''}</b><span class="op">${X.esc(op)}</span></span><span class="rk">${r ? '검색 ' + r + '등' : ''}</span></li>`; }).join('')
      : `<div class="empty">${S2.err ? '허브아이 가게를 읽지 못했어요.<br>' : '아직 없어요.<br>'}⭐ 즐겨찾기에서 [▶ 전부 가져오기]를 누르면<br>허브아이 품목을 먼저 읽어요.</div>`;
    const nOn = ks.filter(k => !off.includes(k)).length, nSt = (sv.fav || []).filter(f => typeOf(f.url) === 'store').length;
    $('selln').textContent = ks.length ? `켠 품목 ${nOn}개 × 가게 ${nSt}곳 = ${nOn * nSt}번 찾아요` : '';
    $('hn').textContent = H.length + '건';
  }
  $('saveOurs').onclick = async () => { const ours = $('ours').value.split(',').map(s => s.trim()).filter(Boolean); if (!ours.length) { toast('가게 이름을 적어 주세요'); return; }
    const { cfg } = await X.get('cfg'); await X.set({ cfg: Object.assign({}, X.DEF, cfg || {}, { ours }) });
    const { db } = await X.get('db'); Object.values(db || {}).forEach(e => Object.values(e.stores || {}).forEach(s => { s.o = X.isOurs(s.m, ours) ? 1 : 0; })); await X.set({ db: db || {} });
    toast('저장했어요'); };
  for (const id of ['auto', 'open']) $(id).onchange = async () => { const { cfg } = await X.get('cfg'); await X.set({ cfg: Object.assign({}, X.DEF, cfg || {}, { [id]: $(id).checked }) }); toast($(id).checked ? '켰어요' : '껐어요'); };
  $('kws').onchange = async e => { const b = e.target.closest('[data-kw]'); if (!b) return; const { cfg } = await X.get('cfg'); const c = Object.assign({}, X.DEF, cfg || {}), off = new Set(c.selloff || []);
    if (b.checked) off.delete(b.dataset.kw); else off.add(b.dataset.kw); c.selloff = [...off]; await X.set({ cfg: c }); };
  $('p-sell').onclick = e => { if (e.target.closest('#hopen')) chrome.tabs.create({ url: HOME }); };
  $('csv').onclick = async () => { const { hist } = await X.get('hist'); const H = hist || []; if (!H.length) { toast('기록이 없어요'); return; }
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"', rows = [['날짜', '시간', '검색어', '옵션', '허브아이 순위', '가게', '가격', '우리와 차이', '우리 가게']];
    H.forEach(h => { const us = (h.list.find(x => x.o) || {}).p; h.list.forEach(x => rows.push([X.day(h.at), X.hm(h.at), h.kw, h.k, h.rank || '', x.m, x.p, us != null && !x.o ? x.p - us : '', x.o ? '우리' : ''])); });
    const blob = new Blob(['﻿' + rows.map(r => r.map(q).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = '허브아이_가격비교_' + X.day() + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('내려받았어요'); };
  $('clr').onclick = async e => { if (!arm(e.currentTarget, '한 번 더 누르면 기록을 모두 지워요')) return; await X.set({ hist: [] }); toast('기록을 지웠어요'); };
  $('diag').onclick = async () => { const v = await X.get(['diag', 'db', 'hist', 'fav', 'sell', 'favRun', 'cfg']);
    // 손님 정보는 없어요: 가게 이름 · 상품 이름 · 가격 · 읽은 결과만
    const sell = v.sell || {}, db = v.db || {};
    const t = JSON.stringify({ ver: X.VER, ua: navigator.userAgent.replace(/\([^)]*\)/, '(…)'), diag: v.diag || null, run: v.favRun || null, off: (v.cfg || {}).selloff || [],
      sell: { at: sell.at, err: sell.err, n: (sell.list || []).length, list: (sell.list || []).slice(0, 30).map(x => [x.name.slice(0, 40), x.kw, Object.keys(x.opts || {}).length]) },
      fav: (v.fav || []).map(f => ({ u: f.url, n: f.name, last: f.last })),
      db: Object.fromEntries(Object.entries(db).slice(0, 30).map(([k, e]) => [k, Object.values(e.stores || {}).map(s => s.m + (s.o ? '*' : '') + ':' + Object.keys(s.opts || {}).join('/'))])) }, null, 1);
    try { await navigator.clipboard.writeText(t); toast('복사했어요 · 대화에 붙여 넣어 주세요'); } catch (e) { toast('복사하지 못했어요'); } };

  chrome.storage.onChanged.addListener((ch, ar) => { if (ar !== 'local') return; if (ch.fav || ch.favRun || ch.cfg) drawFav(); if (ch.db || ch.hist || ch.diag || ch.cfg || ch.sell || ch.fav) draw(); if (ch.sell) drawFav(); });
  draw(); await curLoad(); drawFav();
})();
