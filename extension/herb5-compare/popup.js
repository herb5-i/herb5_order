// 허브아이 비교 도우미 — 크롬 위 아이콘을 누르면 뜨는 작은 창
(async function () {
  'use strict';
  const X = globalThis.H5X, $ = id => document.getElementById(id);
  const toast = m => { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('on'), 2200); };
  // 한 번 더 눌러야 하는 버튼: 글자는 그대로 두고 빨갛게만 (사이트 규칙과 같아요)
  const arm = (b, msg) => { if (b.classList.contains('arm')) { b.classList.remove('arm'); return true; } document.querySelectorAll('.arm').forEach(x => x.classList.remove('arm')); b.classList.add('arm'); toast(msg); setTimeout(() => b.classList.remove('arm'), 3000); return false; };
  $('ver').textContent = 'v' + X.VER;

  async function draw() {
    const v = await X.get(['cfg', 'db', 'hist', 'diag']), cfg = Object.assign({}, X.DEF, v.cfg || {}), db = v.db || {}, H = v.hist || [], d = v.diag;
    $('ours').value = (cfg.ours || []).join(', '); $('auto').checked = cfg.auto !== false; $('open').checked = cfg.open !== false;
    // 지금 화면
    const now = $('now'); now.className = 'st';
    if (!d || Date.now() - d.at > 10 * 60e3) now.textContent = '스마트스토어 상품 화면이나 네이버 쇼핑 검색 결과를 열면 여기에 읽은 결과가 보여요.';
    else if (d.ok) { now.classList.add('ok'); now.textContent = d.type === 'product' ? `상품 화면을 읽었어요 · 옵션 ${d.opts || 0}개` : `검색 결과를 읽었어요 · 상품 ${d.n}개${d.rank ? ' · 허브아이 ' + d.rank + '등' : ''}`; }
    else { now.classList.add('bad'); now.textContent = d.type === 'product' ? '이 상품 화면을 읽지 못했어요. 아래 [진단 정보 복사]를 눌러 보내 주세요.' : '이 검색 결과를 읽지 못했어요. 아래 [진단 정보 복사]를 눌러 보내 주세요.'; }
    // 검색어 목록
    const ks = Object.entries(db).sort((a, b) => (b[1].rankAt || 0) - (a[1].rankAt || 0));
    $('kwn').textContent = ks.length + '개';
    $('kws').innerHTML = ks.length ? ks.map(([k, e]) => { const days = Object.keys(e.rank || {}).sort(), r = days.length ? e.rank[days[days.length - 1]] : null;
      return `<li><span>${X.esc(e.q)}<small>가게 ${Object.keys(e.stores || {}).length}곳${e.rankAt ? ' · ' + X.day(e.rankAt).slice(5).replace('-', '/') + ' ' + X.hm(e.rankAt) : ''}</small></span><span class="rk">${r ? r + '등' : r === 0 ? '<span class="mu">순위 밖</span>' : ''}</span><button class="x" data-del="${X.esc(k)}" title="이 검색어 지우기" aria-label="이 검색어 지우기">✕</button></li>`; }).join('')
      : '<li><span class="mu">아직 없어요</span></li>';
    $('hn').textContent = H.length + '건';
    { const { fav, favRun: R } = await X.get(['fav', 'favRun']); $('favn').textContent = (fav || []).length + '개';
      $('favst').textContent = R && R.on && Date.now() - (R.at || 0) < 60e3 ? `가져오는 중 · ${R.done} / ${R.total}` : R && R.end ? `마지막 가져오기 ${X.day(R.end).slice(5).replace('-', '/')} ${X.hm(R.end)} · ${R.total}개 중 ${R.good}개 읽음` : ''; }
  }
  $('saveOurs').onclick = async () => { const ours = $('ours').value.split(',').map(s => s.trim()).filter(Boolean); if (!ours.length) { toast('가게 이름을 적어 주세요'); return; }
    const { cfg } = await X.get('cfg'); await X.set({ cfg: Object.assign({}, X.DEF, cfg || {}, { ours }) });
    // 이름이 바뀌면 이미 모은 가게의 '우리' 표시도 다시 맞춰요
    const { db } = await X.get('db'); Object.values(db || {}).forEach(e => Object.values(e.stores || {}).forEach(s => { s.o = X.isOurs(s.m, ours) ? 1 : 0; })); await X.set({ db: db || {} });
    toast('저장했어요'); draw(); };
  for (const id of ['auto', 'open']) $(id).onchange = async () => { const { cfg } = await X.get('cfg'); await X.set({ cfg: Object.assign({}, X.DEF, cfg || {}, { [id]: $(id).checked }) }); toast($(id).checked ? '켰어요' : '껐어요'); };
  $('kws').onclick = async e => { const b = e.target.closest('[data-del]'); if (!b) return; if (!arm(b, '한 번 더 누르면 이 검색어를 지워요')) return;
    const { db } = await X.get('db'); delete (db || {})[b.dataset.del]; await X.set({ db: db || {} }); toast('지웠어요'); draw(); };
  $('csv').onclick = async () => { const { hist } = await X.get('hist'); const H = hist || []; if (!H.length) { toast('기록이 없어요'); return; }
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"', rows = [['날짜', '시간', '검색어', '옵션', '허브아이 순위', '가게', '가격', '우리와 차이', '우리 가게']];
    H.forEach(h => { const us = (h.list.find(x => x.o) || {}).p; h.list.forEach(x => rows.push([X.day(h.at), X.hm(h.at), h.kw, h.k, h.rank || '', x.m, x.p, us != null && !x.o ? x.p - us : '', x.o ? '우리' : ''])); });
    const blob = new Blob(['﻿' + rows.map(r => r.map(q).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = '허브아이_가격비교_' + X.day() + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('내려받았어요'); };
  $('clr').onclick = async e => { if (!arm(e.currentTarget, '한 번 더 누르면 기록을 모두 지워요')) return; await X.set({ hist: [] }); toast('기록을 지웠어요'); draw(); };
  $('diag').onclick = async () => { const v = await X.get(['diag', 'db', 'hist']);
    const t = JSON.stringify({ ver: X.VER, ua: navigator.userAgent.replace(/\([^)]*\)/, '(…)'), diag: v.diag || null, kw: Object.keys(v.db || {}).length, hist: (v.hist || []).length }, null, 1);
    try { await navigator.clipboard.writeText(t); toast('복사했어요 · 대화에 붙여 넣어 주세요'); } catch (e) { toast('복사하지 못했어요'); } };
  $('fav').onclick = () => { chrome.tabs.create({ url: chrome.runtime.getURL('fav.html') }); window.close(); };
  draw();
})();
