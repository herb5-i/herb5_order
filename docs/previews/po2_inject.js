// 미리보기 전용 (2026-12-09): 진짜 사이트(src/index.html) 끝에 붙여서 열어요. 재고 관리 › [발주 계산만]만 바꿔요.
// ① 따로 발주 줄: 품목 아래 '＋ 따로' → 식용꽃 혼합 색지정 20 처럼 적기 (재고 · 입고 칸에는 안 들어가요) · 재고에 없는 품목도 맨 아래에
// ② 발주하기 한 뒤에도 '입고 대기 예정'에서 ✎ 고치기 → 수량 · 날짜 · 줄 빼기 → [저장]
(() => {
  const css = document.createElement('style');
  css.textContent = `.pv-banner{position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom) + 76px);transform:translateX(-50%);z-index:9999;background:#b86b00;color:#fff;font-size:12.5px;font-weight:700;border-radius:99px;padding:5px 14px;box-shadow:0 4px 12px rgba(0,0,0,.2);pointer-events:none;white-space:nowrap}
  @media(min-width:1000px){.pv-banner{bottom:14px}}
  .pv-new{outline:2px dashed #b86b00;outline-offset:3px;border-radius:10px}
  .px-add{display:inline-flex;align-items:center;gap:3px;align-self:flex-start;margin-top:3px;min-height:26px;padding:0 9px;border-radius:99px;border:1px dashed var(--po);background:none;color:var(--po);font:700 12px/1 inherit;font-family:inherit;cursor:pointer;white-space:nowrap}
  .px-add:hover{background:var(--pobg)}
  .px-nmw{display:flex;align-items:center;gap:4px;min-width:0}.px-nmw .sgx-nmb{min-width:0}
  .px-plus{flex:none;width:24px;height:24px;border-radius:7px;border:1px dashed var(--po);background:none;color:var(--po);font:800 16px/1 inherit;font-family:inherit;cursor:pointer;padding:0;display:inline-flex;align-items:center;justify-content:center}
  .px-plus:hover{background:var(--pobg)}
  .sgx-r.px-ex{display:flex;align-items:center;gap:8px;padding:6px 14px 8px;border-top:1px dashed var(--line);background:var(--pobg)}
  .px-ex .px-l{flex:none;color:var(--po);font-weight:800;font-size:14px}
  .px-ex input{min-width:0;height:36px;border:1px solid var(--line);border-radius:10px;padding:0 10px;font:inherit;font-size:14px;background:var(--card);color:var(--ink)}
  .px-ex input:focus{outline:2px solid var(--po);outline-offset:-1px}
  .px-ex .px-n{flex:1}.px-ex .px-v{flex:none;width:96px;text-align:right}
  .px-ex .px-x{flex:none;width:32px;height:32px;border-radius:10px;border:0;background:none;color:var(--mute);font-size:16px;cursor:pointer}
  .px-ex .px-x:hover{color:var(--cret);background:var(--card)}
  .px-tag{flex:none;font-size:11px;font-weight:700;color:var(--po);border:1px solid var(--po);border-radius:99px;padding:1px 6px;white-space:nowrap}
  .px-hd{padding:9px 14px;font-size:13px;font-weight:800;color:var(--po);display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  .px-hd small{font-weight:500;color:var(--mute)}
  .px-foot{padding:8px 14px 10px;border-top:1px dashed var(--line)}
  
  .px-sd small{font-size:11px;color:var(--mute)}
  .po-wj.px-wj{flex-direction:column;align-items:stretch}
  .px-wh{display:flex;align-items:center;gap:8px}.px-wh>span{flex:1;min-width:0;display:flex;flex-direction:column}
  .px-wh .btn{flex:none}
  .px-wl{display:flex;flex-direction:column;gap:2px;margin-top:5px;padding-top:5px;border-top:1px dashed rgba(106,75,196,.3)}
  .px-wl .r{display:flex;align-items:center;gap:6px;font-size:12.5px;min-width:0}.px-wl .r span{flex:1;min-width:0}.px-wl .r b{white-space:nowrap}
  .px-wl input{width:84px;height:32px;border:1px solid var(--line);border-radius:9px;padding:0 8px;text-align:right;font:inherit;font-size:13px;background:var(--card);color:var(--ink)}
  .px-wl .r.del span{text-decoration:line-through;opacity:.5}
  .px-wl .px-x{width:30px;height:30px;border:0;border-radius:9px;background:none;color:var(--mute);cursor:pointer;font-size:15px}
  .px-eb{display:flex;gap:6px;justify-content:flex-end;margin-top:6px;flex-wrap:wrap}
  .px-chg{color:var(--cadj);font-weight:700;font-size:11px;white-space:nowrap}
  .px-note{font-size:11.5px;color:var(--mute);margin:6px 0 0;line-height:1.5}
  @media(max-width:430px){.sgx-r.px-ex{padding:6px 8px 8px;gap:5px}.px-ex .px-v{width:62px;padding:0 7px}.px-ex input{padding:0 8px}.px-ex .px-x{width:26px}.px-ex .px-tag{display:none}}`;
  document.head.appendChild(css);
  const ban = document.createElement('div'); ban.className = 'pv-banner'; ban.textContent = '미리보기 · 예시 발주 · 주황 점선이 바뀌는 곳'; document.body.appendChild(ban);
  // 따로 발주 줄 (예시 1개) · v는 글자 그대로 (20, 20팩, 3박스) — 재고와 안 섞여서 단위가 자유로워요
  let EX = [{ id: 'x1', p: '식용꽃 혼합', n: '식용꽃 혼합 색지정', v: '20' }];
  const unitOf = key => { try { const x = stkCompute().items.find(i => i.key === key); return x ? sgUnit(x) : ''; } catch (e) { return ''; } };
  const exTxt = e => { const s = String(e.v || '').trim(); return /^\d+(\.\d+)?$/.test(s) && e.p ? s + (stkIsW(unitOf(e.p)) ? 'g' : unitOf(e.p)) : s; };
  const exOk = e => e.n.trim() && String(e.v || '').trim();
  const nid = () => 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4);
  function exRow(e) { return `<div class="sgx-r po px-ex pv-new" data-pxrow="${e.id}"><input class="px-n" data-pxn="${e.id}" value="${esc(e.n)}" placeholder="${e.p ? esc(e.p) + ' 색지정' : '품목 이름'}" aria-label="따로 발주 품목 이름" autocomplete="off"><input class="px-v" data-pxv="${e.id}" value="${esc(e.v)}" placeholder="${e.p ? '20' : '20팩'}" inputmode="text" aria-label="따로 발주 수량" autocomplete="off"><span class="px-tag">재고 X</span><button type="button" class="px-x" data-pxdel="${e.id}" aria-label="이 줄 빼기">✕</button></div>`; }
  const _row = poRow;
  poRow = function (x) { const h = _row(x).replace(/(<span class="sgx-nmb"[^>]*>[^<]*<\/span>)/, `<span class="px-nmw">$1<button type="button" class="px-plus" data-pxadd="${esc(x.key)}" aria-label="${esc(x.key)} 따로 발주 더하기" title="따로 발주 더하기">+</button></span>`);
    return h + EX.filter(e => e.p === x.key).map(exRow).join(''); };
  // 재고에 없는 품목 (맨 아래 칸)
  function freeBox() { const L = EX.filter(e => !e.p); return `<div class="sgx-gb px-free" role="rowgroup"><div class="px-hd">재고에 없는 품목 <small>발주에만 적어요 · 재고 · 입고 칸엔 안 들어가요</small></div>${L.map(exRow).join('')}<div class="px-foot"><button type="button" class="px-add" data-pxadd="">＋ 품목 적기</button></div></div>`; }
  const _rs = renderStock;
  renderStock = function () { const r = _rs.apply(this, arguments); try { if (sgMode === 'po') { const t = document.querySelector('.sgx-tbl'); if (t && !t.querySelector('.px-free')) t.insertAdjacentHTML('beforeend', freeBox()); } } catch (e) {} return r; };
  // 옆 칸: 품목 아래에 따로 발주 줄 · 날짜는 위 품목을 따라가요
  const _side = poSideHtml;
  const exDue = e => e.p ? poItemDue(e.p) : poDue();
  poSideHtml = function () { const L = poList(), X = EX.filter(exOk), G = {};
    L.forEach(r => { const d = poItemDue(r.x.key); (G[d] = G[d] || { L: [], F: [] }).L.push(r); });
    X.forEach(e => { if (e.p && L.some(r => r.x.key === e.p)) return; const d = exDue(e); (G[d] = G[d] || { L: [], F: [] }).F.push(e); });
    const ds = Object.keys(G).sort(), n = L.length + X.length;
    const exLine = e => `<div class="sgx-dr po-dr px-sd"><span class="k">${esc(e.n)}<small>따로 · 재고 X</small></span><b class="po">${esc(exTxt(e))}</b><span></span></div>`;
    return `<div class="pv-new"><div class="sgx-dh"><b>발주</b>${n ? `<span class="sgx-tags"><em class="sgx-tg t-po">${n}품목</em>${X.length ? `<em class="sgx-tg t-po">따로 ${X.length}</em>` : ''}${ds.length > 1 ? `<em class="sgx-tg t-po">날짜 ${ds.length}개</em>` : ''}</span>` : '<small>발주량을 적으면 여기 모여요 · 여러 기기에서 같이 보여요</small>'}</div>
      ${n ? ds.map(d => `<div class="po-g"><button type="button" class="po-cb on" data-pocal="grp:${d}">${PO_IC_CAL}<span>${esc(poRel(d))}</span></button><small>아침에 입고 칸으로 · ${G[d].L.length}품목${G[d].F.length + G[d].L.reduce((a, r) => a + EX.filter(e => e.p === r.x.key && exOk(e)).length, 0) ? ' + 따로' : ''}</small></div>
        <div class="sgx-dl">${G[d].L.map(({ x, v }) => `<div class="sgx-dr po-dr"><span class="k">${esc(x.key)}<small>${poCur(x) === null ? '미입력' : esc(stkShow(sgUnit(x), poCur(x)))} → ${esc(stkShow(sgUnit(x), poSum(x)))}</small></span><b class="po">${esc(stkShow(sgUnit(x), v))}</b><button type="button" class="po-cb sm" data-pocal="item:${esc(x.key)}">${PO_IC_CAL}<span>${esc(poDayLab(d).replace(/\(.\)/, ''))}</span></button></div>` + EX.filter(e => e.p === x.key && exOk(e)).map(exLine).join('')).join('')}${G[d].F.map(exLine).join('')}</div>`).join('') + `
      <p class="po-due">따로 적은 줄은 발주 목록 · 복사 글에만 나오고 <b>재고 · 입고 칸에는 안 들어가요</b></p>
      <div class="sgx-db"><button type="button" class="btn sm" data-poclr>비우기</button><button type="button" class="btn" data-pocopy>복사</button><button type="button" class="btn pri" data-posend>발주하기</button></div>` : ''}</div>${poWaitHtml()}<p class="msg" id="sgx-msg"></p>`; };
  // 발주하기: 따로 줄도 같은 날 발주에 같이 (ex: 1 → 입고 칸엔 안 넣어요)
  poSendNow = async function () { const L = poList(), X = EX.filter(exOk); if (!L.length && !X.length) throw new Error('적은 발주량이 없어요'); const G = {};
    L.forEach(({ x, v }) => { const d = poItemDue(x.key); (G[d] = G[d] || []).push({ key: x.key, v, unit: sgUnit(x) }); EX.filter(e => e.p === x.key && exOk(e)).forEach(e => G[d].push({ key: e.n.trim(), ex: 1, p: e.p, t: exTxt(e) })); });
    X.forEach(e => { if (e.p && L.some(r => r.x.key === e.p)) return; const d = exDue(e); (G[d] = G[d] || []).push({ key: e.n.trim(), ex: 1, p: e.p, t: exTxt(e) }); });
    const ds = Object.keys(G).sort(), now = new Date().toISOString(), D = poDoc(); D.jobs = poJobs().concat(ds.map((d, i) => ({ id: 'p' + Date.now().toString(36) + i, at: now, by: '미리보기', due: d, st: 'wait', items: G[d] }))); D.po = {}; D.due = {}; stock[PO_ID] = D; EX = [];
    return '발주했어요 · ' + ds.map(x => poDueTxt(x)).join(' · ') + ' (미리보기)'; };
  // 입고 대기 예정: 줄마다 보이고 ✎로 고치기
  let ED = null;   // { id, due, items: [{key, v, unit, ex, t, del}] }
  const itTxt = r => r.ex ? r.t : stkShow(r.unit, r.v);
  poWaitHtml = function () { const W = poJobs().filter(j => j.st === 'wait'); if (!W.length) return '';
    return `<div class="po-wait pv-new">${W.map(j => { const ed = ED && ED.id === j.id;
      return `<div class="po-wj px-wj"><div class="px-wh"><span><b>${esc(poDueTxt(ed ? ED.due : j.due))}</b> 입고 대기 예정 · ${j.items.filter(r => !r.ex).length}품목${j.items.some(r => r.ex) ? ' + 따로 ' + j.items.filter(r => r.ex).length : ''}${j.ed ? ` <span class="px-chg">· 고침 ${esc(j.ed)}</span>` : ''}</span>${ed ? '' : `<button type="button" class="btn sm" data-pxed="${j.id}" aria-label="이 발주 고치기">✎ 고치기</button><button type="button" class="btn sm" data-pocan="${esc(j.id)}">취소</button>`}</div>
        <div class="px-wl">${(ed ? ED.items : j.items).map((r, i) => `<div class="r${r.ex ? ' ex' : ''}${r.del ? ' del' : ''}"><span>${esc(r.key)}${r.ex ? ' <small style="color:var(--mute)">따로</small>' : ''}</span>${ed ? (r.del ? `<button type="button" class="btn sm" data-pxundo="${i}">되돌리기</button>` : `<input data-pxeq="${i}" value="${esc(r.ex ? r.t : retFmtQ(r.unit, r.v))}" aria-label="${esc(r.key)} 수량"><button type="button" class="px-x" data-pxedel="${i}" aria-label="${esc(r.key)} 빼기">✕</button>`) : `<b class="po">${esc(itTxt(r))}</b>`}</div>`).join('')}</div>
        ${ed ? `<div class="px-eb"><button type="button" class="po-cb" data-pxedd="1">${PO_IC_CAL}<span>${esc(poRel(ED.due))}</span></button><span style="flex:1"></span><button type="button" class="btn sm" data-pxeno="1">그만</button><button type="button" class="btn sm pri" data-pxesave="1">저장</button></div><p class="px-note">들어오기 전(아침 6시 전)까지 고칠 수 있어요 · 이미 입고 칸으로 넘어간 발주는 입고 칸에서 숫자를 고쳐요</p>` : ''}</div>`; }).join('')}</div>`; };
  const side = () => { try { poRefreshSide(); } catch (e) {} };
  // 입력: 다시 그리지 않고 옆 칸만
  document.addEventListener('input', e => { const t = e.target, d = t.dataset || {};
    if (d.pxn || d.pxv) { const x = EX.find(q => q.id === (d.pxn || d.pxv)); if (!x) return; if (d.pxn) x.n = t.value; else x.v = t.value; side(); }
    if (d.pxeq !== undefined && ED) { const r = ED.items[+d.pxeq]; if (r.ex) r.t = t.value.trim(); else { const q = retParse(t.value.trim(), r.key, r.unit); t.style.borderColor = q && !q.err && q.v > 0 ? '' : 'var(--cret)'; if (q && !q.err && q.v > 0) r.v = q.v; } } }, true);
  document.addEventListener('click', e => { const t = e.target.closest && e.target.closest('[data-pxadd],[data-pxdel],[data-pxed],[data-pxedel],[data-pxundo],[data-pxeno],[data-pxesave],[data-pxedd]'); if (!t) return; e.preventDefault(); e.stopPropagation(); const d = t.dataset;
    if (d.pxadd !== undefined) { const id = nid(); EX.push({ id, p: d.pxadd, n: d.pxadd ? d.pxadd + ' ' : '', v: '' }); renderStock(); setTimeout(() => { const i = document.querySelector(`[data-pxn="${id}"]`); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); i.scrollIntoView({ block: 'center', behavior: 'smooth' }); } }, 50); return; }
    if (d.pxdel) { EX = EX.filter(q => q.id !== d.pxdel); renderStock(); return; }
    if (d.pxed) { const j = poJobs().find(q => q.id === d.pxed); ED = { id: j.id, due: j.due, items: JSON.parse(JSON.stringify(j.items)) }; side(); return; }
    if (d.pxedel !== undefined) { ED.items[+d.pxedel].del = 1; side(); return; }
    if (d.pxundo !== undefined) { delete ED.items[+d.pxundo].del; side(); return; }
    if (d.pxeno) { ED = null; side(); return; }
    if (d.pxedd) { poCalShow(t, 'job:' + ED.id); return; }
    if (d.pxesave) { if (!confirmTap(t, 'pxesave', '한 번 더 누르면 이 발주를 고쳐요')) return; const keep = ED.items.filter(r => !r.del), D = poDoc(), now = new Date();
      D.jobs = poJobs().map(j => j.id !== ED.id ? j : keep.length ? Object.assign({}, j, { due: ED.due, items: keep.map(r => { const c = Object.assign({}, r); delete c.del; return c; }), ed: (now.getMonth() + 1) + '/' + now.getDate() + ' 미리보기' }) : Object.assign({}, j, { st: 'cancel', doneAt: now.toISOString() }));
      stock[PO_ID] = D; ED = null; renderStock(); shareToast(keep.length ? '발주를 고쳤어요 (미리보기)' : '줄을 다 빼서 이 발주는 취소했어요 (미리보기)'); }
  }, true);
  // 복사 글: 따로 줄은 위 품목 바로 아래
  document.addEventListener('click', e => { if (!e.target.closest || !e.target.closest('[data-pocopy]')) return; e.preventDefault(); e.stopPropagation(); const L = poList(), dt = new Date(), out = ['[허브아이] 발주 ' + (dt.getMonth() + 1) + '/' + dt.getDate()];
    L.forEach(({ x, v }) => { out.push('· ' + x.key + ' ' + stkShow(sgUnit(x), v)); EX.filter(q => q.p === x.key && exOk(q)).forEach(q => out.push('· ' + q.n.trim() + ' ' + exTxt(q))); });
    EX.filter(q => exOk(q) && !(q.p && L.some(r => r.x.key === q.p))).forEach(q => out.push('· ' + q.n.trim() + ' ' + exTxt(q)));
    const txt = out.join('\n'); try { navigator.clipboard.writeText(txt); } catch (er) {} shareToast('복사했어요: ' + txt.split('\n').slice(1).join(' / ')); }, true);
  // 달력: 고치는 발주 날짜도 같은 작은 달력으로
  const _pick = poCalPick, _show = poCalShow;
  poCalShow = function (btn, target) { if (target.startsWith('job:')) { _show(btn, 'grp:' + ED.due); poCalT = target; const tt = poCalEl.querySelector('.t'); if (tt) tt.textContent = '이 발주 들어올 날을 이 날로'; return; } return _show(btn, target); };
  poCalPick = function (s) { if (poCalT.startsWith('job:')) { ED.due = s; poCalEl.hidden = true; side(); return; } return _pick(s); };
  function seed() { const add = (id, name, base, unit) => { if (!stock[id]) stock[id] = { name, base, unit, adj: [] }; };
    add('pv_a', '로즈마리', 3000, 'g'); add('pv_b', '애플민트 보통잎', 2500, 'g'); add('pv_c', '타임', 800, 'g'); add('pv_d', '자스민', 4, '팩'); add('pv_e', '식용꽃 혼합', 6, '팩'); add('pv_f', '스피아민트', 1200, 'g'); add('pv_g', '비올라', 3, '팩');
    const t1 = poDue(), now = new Date().toISOString();
    stock[PO_ID] = { kind: 'order', name: '__order', sf: { '식용꽃 혼합': 30, '로즈마리': 4000 }, po: { '식용꽃 혼합': 30, '로즈마리': 2000, '타임': 1000 }, due: {},
      jobs: [{ id: 'pvjob1', at: now, by: '사장님', due: t1, st: 'wait', items: [{ key: '자스민', v: 6, unit: '팩' }, { key: '비올라', v: 3, unit: '팩' }, { key: '비올라 노랑만', ex: 1, p: '비올라', t: '2팩' }] }] }; }
  function go() { try { seed(); const t = document.querySelector('.tab[data-t=stock]'); if (t) t.click(); try { subSet('stock', 'cur', true); } catch (e) {} sgMode = 'po'; renderStock(); setTimeout(() => window.scrollTo(0, 0), 300); } catch (e) { console.error(e); } }
  if (document.readyState === 'complete') setTimeout(go, 1200); else addEventListener('load', () => setTimeout(go, 1200));
})();
