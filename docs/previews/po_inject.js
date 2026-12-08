// 미리보기 전용: 진짜 사이트(src/index.html) 끝에 붙여서 열어요. 사이트 원래 모양은 그대로, 재고 관리 › [발주] 칸 오른쪽 상자만 바꿔요.
// ① 품목마다 들어올 날 (작은 📅 달력) ② 들어올 날끼리 묶어 보기 ③ 발주 → 입고: '언제 들어오나' 날짜순 한 줄씩
(() => {
  const DAY = 864e5, kd = off => new Date(Date.now() + 9 * 3600e3 + off * DAY).toISOString().slice(0, 10);
  const W = '일월화수목금토', wd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };
  const lab = s => { const [, m, d] = s.split('-').map(Number); return m + '/' + d + '(' + W[wd(s)] + ')'; };
  const dd = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
  const today = kd(0), rel = s => s === today ? '오늘' : s === kd(1) ? '내일' : s === kd(2) ? '모레' : lab(s);
  const nextWd = () => { let i = 1; while ([0, 6].includes(wd(kd(i)))) i++; return kd(i); };
  const q = (v, u) => { try { return stkShow(u, v); } catch (e) { return v + u; } };
  // 예시: 지금 적는 발주 (품목마다 들어올 날) + 이미 보낸 발주 (품목 한 줄씩)
  const due = {}; let defDue = nextWd();
  const SENT = [   // key, 양, 단위, 발주한 날, 들어올 날, 들어온 날(null = 아직)
    ['자스민', 6, '팩', kd(0), kd(5), null],
    ['식용꽃 혼합', 5, '팩', kd(0), kd(1), null],
    ['로즈마리', 2000, 'g', kd(-1), kd(0), null],
    ['애플민트 보통잎', 3000, 'g', kd(-1), kd(0), null],
    ['딜', 500, 'g', kd(-1), kd(0), null],
    ['나스터튬잎', 1000, 'g', kd(-4), kd(-1), null],
    ['식용꽃 혼합', 4, '팩', kd(-4), kd(-1), kd(-1)],
    ['비올라', 3, '팩', kd(-4), kd(-1), kd(-1)],
    ['타임', 1000, 'g', kd(-7), kd(-6), kd(-5)]
  ];
  const css = document.createElement('style');
  css.textContent = `.pv-banner{position:fixed;left:50%;top:8px;transform:translateX(-50%);z-index:9999;background:#b86b00;color:#fff;font-size:13px;font-weight:700;border-radius:99px;padding:5px 14px;box-shadow:0 4px 12px rgba(0,0,0,.2);pointer-events:none;white-space:nowrap}
  .pv-new{outline:2px dashed #b86b00;outline-offset:4px;border-radius:8px}
  .pv-g{display:flex;align-items:center;gap:8px;margin:10px 0 2px}
  .pv-g small{color:var(--mute);font-size:12.5px}
  .pv-cb{display:inline-flex;align-items:center;gap:4px;min-height:32px;padding:0 10px;border-radius:99px;border:1px solid var(--line);background:var(--card);color:var(--ink);font:700 13px inherit;font-family:inherit;cursor:pointer;white-space:nowrap}
  .pv-cb svg{flex:none}.pv-cb.on{border-color:#6b4bd1;color:#6b4bd1;background:#efeafd}
  html.dark .pv-cb.on{border-color:#a08af0;color:#a08af0;background:#2a2440}
  .pv-cb.sm{min-height:28px;padding:0 8px;font-size:12.5px;font-weight:600}
  .pv-cb.late{border-color:#f3b8a5;color:#c2410c;background:#fde8e1}.pv-cb.td{border-color:#f5d28a;color:#b45309;background:#fff4e2}
  html.dark .pv-cb.late{border-color:#5a2a1e;color:#ff8a65;background:#3a201a}html.dark .pv-cb.td{border-color:#4a3a12;color:#f2a600;background:#2e2512}
  .pv-row{display:flex;align-items:center;gap:8px;padding:7px 0;border-top:1px dashed var(--line);font-size:14px}
  .pv-row .k{flex:1;font-weight:600}.pv-row .k small{display:block;font-weight:500;color:var(--mute);font-size:12px}
  .pv-row b{white-space:nowrap;color:#6b4bd1}html.dark .pv-row b{color:#a08af0}
  .pv-io{margin-top:14px;padding-top:12px;border-top:1px dashed var(--line)}
  .pv-sec{display:flex;align-items:center;gap:6px;margin:12px 0 2px;font-size:13.5px;font-weight:800}
  .pv-sec small{font-weight:500;color:var(--mute)}
  .pv-sec.l{color:#c2410c}.pv-sec.t{color:#b45309}.pv-sec.f{color:#6b4bd1}.pv-sec.k{color:#2f7d55}
  html.dark .pv-sec.l{color:#ff8a65}html.dark .pv-sec.t{color:#f2a600}html.dark .pv-sec.f{color:#a08af0}html.dark .pv-sec.k{color:#6cc28f}
  .pv-ok{color:#2f7d55;font-weight:700;font-size:12.5px;white-space:nowrap}html.dark .pv-ok{color:#6cc28f}
  .pv-done summary{cursor:pointer;list-style:none}.pv-done summary::-webkit-details-marker{display:none}
  .pv-cal{position:fixed;z-index:10000;background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:16px;box-shadow:0 10px 30px rgba(0,0,0,.18);padding:10px;width:252px}
  .pv-cal .h{display:flex;align-items:center;gap:6px;margin-bottom:6px}.pv-cal .h b{flex:1;text-align:center;font-size:14px}
  .pv-cal .h button{width:32px;height:32px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--ink);cursor:pointer}
  .pv-cal .g{display:grid;grid-template-columns:repeat(7,1fr);gap:2px;text-align:center;font-size:13px}
  .pv-cal .w{color:var(--mute);font-size:11.5px;padding:2px 0}.pv-cal .w.su{color:#c0392b}
  .pv-cal .d{height:32px;border-radius:9px;border:0;background:none;color:var(--ink);font:600 13px inherit;font-family:inherit;cursor:pointer}
  .pv-cal .d:hover{background:var(--soft,#f0f3ef)}.pv-cal .d.su{color:#c0392b}.pv-cal .d.sa{color:#2f6fd0}
  .pv-cal .d.td{outline:1.5px solid var(--line)}.pv-cal .d.on{background:#6b4bd1;color:#fff}
  .pv-cal .d:disabled{opacity:.3;cursor:default;background:none}
  .pv-cal .t{font-size:12px;color:var(--mute);margin:6px 2px 0}`;
  document.head.appendChild(css);
  const ban = document.createElement('div'); ban.className = 'pv-banner'; ban.textContent = '미리보기 · 예시 발주 · 주황 점선이 바뀌는 곳'; document.body.appendChild(ban);
  const ICAL = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M8 3v4M16 3v4M4 10h16"/></svg>';
  // ① 지금 적는 발주: 들어올 날끼리 묶어요
  function basketHtml() { const L = poList(); if (!L.length) return '';
    const G = {}; L.forEach(r => { const d = due[r.x.key] || defDue; (G[d] = G[d] || []).push(r); });
    const ds = Object.keys(G).sort();
    return `<div class="pv-new"><div class="sgx-dh"><b>발주</b><span class="sgx-tags"><em class="sgx-tg t-po">${L.length}품목</em>${ds.length > 1 ? `<em class="sgx-tg t-po">날짜 ${ds.length}개</em>` : ''}</span></div>
      ${ds.map(d => `<div class="pv-g"><button type="button" class="pv-cb on" data-cal="grp:${d}" aria-label="${lab(d)} 묶음 들어올 날 바꾸기">${ICAL}${rel(d) === lab(d) ? lab(d) : rel(d) + ' ' + lab(d)}</button><small>아침 입고 칸에 들어가요 · ${G[d].length}품목</small></div>
        ${G[d].map(({ x, v }) => `<div class="pv-row"><span class="k">${esc(x.key)}<small>재고 ${poCur(x) === null ? '미입력' : esc(q(poCur(x), sgUnit(x)))} → ${esc(q(poSum(x), sgUnit(x)))}</small></span><b>${esc(q(v, sgUnit(x)))}</b><button type="button" class="pv-cb sm" data-cal="item:${esc(x.key)}" aria-label="${esc(x.key)} 들어올 날">${ICAL}${esc(lab(due[x.key] || defDue).replace(/\(.\)/, ''))}</button></div>`).join('')}`).join('')}
      <p class="po-due" style="margin-top:10px">📅 품목 옆 날짜를 누르면 그 품목만, 위 날짜를 누르면 묶음을 한꺼번에 바꿔요</p></div>
      <div class="sgx-db"><button type="button" class="btn sm" data-poclr>비우기</button><button type="button" class="btn" data-pocopy>복사</button><button type="button" class="btn pri" data-pvsend>발주하기</button></div>`; }
  // ② 발주 → 입고: '언제 들어오나'를 날짜순으로
  function ioHtml() {
    const wait = SENT.filter(r => !r[5]), late = wait.filter(r => r[4] < today), td = wait.filter(r => r[4] === today), fut = wait.filter(r => r[4] > today), got = SENT.filter(r => r[5] && dd(r[5], today) <= 7);
    const row = (r, i, kind) => `<div class="pv-row"><span class="k">${esc(r[0])}<small>${lab(r[3])} 발주${r[5] ? '' : kind === 'l' ? ' · 예정 ' + lab(r[4]) : ''}</small></span><b style="color:inherit;font-weight:600">${esc(q(r[1], r[2]))}</b>${r[5] ? `<span class="pv-ok">✓ ${lab(r[5])}</span>` : `<button type="button" class="pv-cb sm${kind === 'l' ? ' late' : kind === 't' ? ' td' : ''}" data-cal="sent:${i}" aria-label="${esc(r[0])} 예정일 바꾸기">${ICAL}${kind === 'l' ? dd(r[4], today) + '일 늦음' : kind === 't' ? '오늘' : esc(lab(r[4]).replace(/\(.\)/, ''))}</button>`}</div>`;
    const idx = r => SENT.indexOf(r), FD = {}; fut.forEach(r => (FD[r[4]] = FD[r[4]] || []).push(r));
    return `<div class="pv-io pv-new"><div class="sgx-dh"><b>🚚 언제 들어오나</b><span class="sgx-tags">${late.length ? `<em class="sgx-tg" style="background:#fde8e1;color:#c2410c">늦음 ${late.length}</em>` : ''}${td.length ? `<em class="sgx-tg" style="background:#fff4e2;color:#b45309">오늘 ${td.length}</em>` : ''}${fut.length ? `<em class="sgx-tg t-po">앞으로 ${fut.length}</em>` : ''}</span></div>
      ${late.length ? `<div class="pv-sec l">🔴 늦음 <small>예정일이 지났는데 아직 안 왔어요</small></div>${late.map(r => row(r, idx(r), 'l')).join('')}` : ''}
      ${td.length ? `<div class="pv-sec t">📦 오늘 들어올 것 <small>입고 칸에 들어가 있어요</small></div>${td.map(r => row(r, idx(r), 't')).join('')}` : ''}
      ${Object.keys(FD).sort().map(d => `<div class="pv-sec f">🗓 ${rel(d) === lab(d) ? lab(d) : rel(d) + ' ' + lab(d)} <small>${FD[d].length}품목</small></div>${FD[d].map(r => row(r, idx(r), 'f')).join('')}`).join('')}
      ${got.length ? `<details class="pv-done"><summary class="pv-sec k">✅ 최근 들어옴 ${got.length} <small>▾ 펼치기</small></summary>${got.map(r => row(r, idx(r), 'k')).join('')}</details>` : ''}</div>`; }
  const _side = poSideHtml;
  poSideHtml = function () { const h = _side(), m = h.match(/<p class="msg" id="sgx-msg"><\/p>$/); return basketHtml() + ioHtml() + '<p class="msg" id="sgx-msg"></p>'; };
  // 작은 달력
  let cal = null, calT = '', calM = null;
  function calShow(btn, target) { calT = target; const cur = target.startsWith('grp:') ? target.slice(4) : target.startsWith('item:') ? (due[target.slice(5)] || defDue) : SENT[+target.slice(5)][4];
    calM = cur.slice(0, 7); if (!cal) { cal = document.createElement('div'); cal.className = 'pv-cal'; cal.setAttribute('role', 'dialog'); cal.setAttribute('aria-label', '들어올 날 고르기'); document.body.appendChild(cal); }
    cal._cur = cur; cal._btn = btn; calDraw(); cal.hidden = false; calPlace(); }
  function calPlace() { if (!cal || cal.hidden || !cal._btn || !cal._btn.isConnected) { if (cal) cal.hidden = true; return; } const r = cal._btn.getBoundingClientRect(), w = 252, h = cal.offsetHeight || 300; if (r.bottom < 0 || r.top > innerHeight) { cal.hidden = true; return; } let x = Math.min(Math.max(8, r.left), innerWidth - w - 8), y = r.bottom + 6; if (y + h > innerHeight - 8) y = Math.max(8, r.top - h - 6); cal.style.left = x + 'px'; cal.style.top = y + 'px'; }   // 화면을 움직여도 날짜 버튼을 따라가요
  function calDraw() { const [y, m] = calM.split('-').map(Number), first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(), n = new Date(Date.UTC(y, m, 0)).getUTCDate();
    let g = '일월화수목금토'.split('').map((w, i) => `<span class="w${i === 0 ? ' su' : ''}">${w}</span>`).join('') + '<span></span>'.repeat(first);
    for (let d = 1; d <= n; d++) { const s = y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'), w = wd(s);
      g += `<button type="button" class="d${w === 0 ? ' su' : w === 6 ? ' sa' : ''}${s === today ? ' td' : ''}${s === cal._cur ? ' on' : ''}" data-day="${s}"${s < today ? ' disabled' : ''}>${d}</button>`; }
    cal.innerHTML = `<div class="h"><button type="button" data-mv="-1" aria-label="지난달">‹</button><b>${y}년 ${m}월</b><button type="button" data-mv="1" aria-label="다음 달">›</button></div><div class="g">${g}</div><p class="t">${calT.startsWith('grp:') ? '이 묶음 품목을 모두 이 날로' : calT.startsWith('item:') ? calT.slice(5) + '만 이 날로' : SENT[+calT.slice(5)][0] + ' 예정일을 이 날로'}</p>`; }
  document.addEventListener('click', e => {
    const c = e.target.closest('[data-cal]'); if (c) { e.preventDefault(); e.stopPropagation(); calShow(c, c.dataset.cal); return; }
    if (cal && !cal.hidden && cal.contains(e.target)) { e.stopPropagation(); const mv = e.target.closest('[data-mv]'), dy = e.target.closest('[data-day]');
      if (mv) { const [y, m] = calM.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + Number(mv.dataset.mv), 1)); calM = d.toISOString().slice(0, 7); calDraw(); }
      if (dy) { const s = dy.dataset.day;
        if (calT.startsWith('grp:')) { const from = calT.slice(4); poList().forEach(({ x }) => { if ((due[x.key] || defDue) === from) due[x.key] = s; }); if (from === defDue) defDue = s; }
        else if (calT.startsWith('item:')) due[calT.slice(5)] = s; else SENT[+calT.slice(5)][4] = s;
        cal.hidden = true; renderStock(); shareToast(lab(s) + ' 아침에 들어오는 걸로 바꿨어요 (미리보기)'); }
      return; }
    if (cal && !cal.hidden) cal.hidden = true;
    const sd = e.target.closest('[data-pvsend]'); if (sd) { e.preventDefault(); e.stopPropagation(); const L = poList(); if (!L.length) return;
      L.forEach(({ x, v }) => SENT.unshift([x.key, v, sgUnit(x), today, due[x.key] || defDue, null])); const n = new Set(L.map(({ x }) => due[x.key] || defDue)).size;
      Object.keys(poDoc().po || {}).forEach(k => poDoc().po[k] = null); Object.keys(due).forEach(k => delete due[k]); renderStock(); shareToast('발주했어요 · 들어올 날 ' + n + '개로 나눠서 기다려요 (미리보기)'); }
  }, true);
  addEventListener('keydown', e => { if (e.key === 'Escape' && cal) cal.hidden = true; });
  addEventListener('scroll', calPlace, true); addEventListener('resize', calPlace);
  function seed() {
    const add = (id, name, base, unit) => { if (!stock[id]) stock[id] = { name, base, unit, adj: [] }; };
    add('pv_a', '로즈마리', 3000, 'g'); add('pv_b', '애플민트 보통잎', 2500, 'g'); add('pv_c', '타임', 800, 'g'); add('pv_d', '자스민', 4, '팩'); add('pv_e', '식용꽃 혼합', 6, '팩'); add('pv_f', '스피아민트', 1200, 'g'); add('pv_g', '비올라', 3, '팩'); add('pv_h', '나스터튬잎', 400, 'g'); add('pv_i', '딜', 300, 'g');
    stock[PO_ID] = { kind: 'order', name: '__order', sf: { '로즈마리': 4000, '자스민': 8 }, po: { '타임': 1000, '스피아민트': 1000, '자스민': 4, '로즈마리': 2000 }, jobs: [] };
    due['자스민'] = kd(7);   // 예: 자스민은 다음 주에 들어와요
  }
  function go() { try { seed(); const t = document.querySelector('.tab[data-t=stock]'); if (t) t.click(); try { subSet('stock', 'cur', true); } catch (e) {} sgMode = 'po'; renderStock(); setTimeout(() => window.scrollTo(0, 0), 300); } catch (e) { console.error(e); } }
  if (document.readyState === 'complete') setTimeout(go, 1200); else addEventListener('load', () => setTimeout(go, 1200));
})();
