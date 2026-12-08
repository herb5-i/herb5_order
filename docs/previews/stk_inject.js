// 미리보기 전용: 진짜 사이트(src/index.html) 끝에 붙여서 열어요. 재고 관리에서 품목 이름을 누르면 열리는 '재고 수정' 창 안만 새 모양으로 바꿔요.
// 재고 표와 같은 말 · 색: 입고(초록) · 반송(빨강) · 폐기(회색) · 맞추기(파랑) / 칸 하나에 '2kg · 500g'처럼 적기 / 완료 전 미리 계산 / 최근 기록
(() => {
  const css = document.createElement('style');
  css.textContent = `.pv-banner{position:fixed;left:50%;bottom:10px;transform:translateX(-50%);z-index:9999;background:#b86b00;color:#fff;font-size:13px;font-weight:700;border-radius:99px;padding:5px 14px;box-shadow:0 4px 12px rgba(0,0,0,.2);pointer-events:none;white-space:nowrap}
  .sdx{display:flex;flex-direction:column;gap:12px}
  .sdx-top{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px}
  .sdx-now{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
  .sdx-now small{font-size:12.5px;color:var(--mute);font-weight:700;width:100%}
  .sdx-now b{font-size:30px;font-weight:800;letter-spacing:-.02em;line-height:1.1}
  .sdx-st{font-size:12px;font-weight:800;border-radius:6px;padding:2px 8px;white-space:nowrap}
  .sdx-st.ok{background:var(--tin);color:var(--cin)}.sdx-st.lo{background:var(--ramb);color:#b45309}.sdx-st.out{background:var(--tret);color:var(--cret)}
  html.dark .sdx-st.lo{color:#f2a600}
  .sdx-sub{display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:8px;font-size:13px;color:var(--mute)}.sdx-sub span{white-space:nowrap}
  .sdx-card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px 14px;display:flex;flex-direction:column;gap:10px}
  .sdx-h{display:flex;align-items:center;gap:8px}.sdx-h b{font-size:14.5px}.sdx-h small{color:var(--mute);font-size:12px}
  .sdx .sgx-modes{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
  .sdx .sgx-mode{align-items:center;padding:7px 4px}
  .sdx .sgx-mode.on.t-adj{background:var(--tadj);border-color:var(--cadj);color:var(--cadj)}
  .sdx-in{display:flex;align-items:center;height:46px;border:1.5px solid var(--line);border-radius:12px;background:var(--card);padding:0 12px}
  .sdx-in input{flex:1;min-width:0;height:100%;border:0!important;outline:0;background:transparent!important;box-shadow:none!important;padding:0!important;border-radius:0!important;font:inherit;font-size:18px;font-weight:800;color:var(--ink);text-align:right}
  .sdx-in input::placeholder{font-size:14px;font-weight:500;color:var(--mute)}
  .sdx-in em{font-style:normal;color:var(--mute);margin-left:6px;font-size:13px;white-space:nowrap}
  .sdx-in.t-in:focus-within,.sdx-in.t-in.has{border-color:var(--cin);background:var(--tin)}.sdx-in.t-ret:focus-within,.sdx-in.t-ret.has{border-color:var(--cret);background:var(--tret)}
  .sdx-in.t-wst:focus-within,.sdx-in.t-wst.has{border-color:var(--cwst);background:var(--twst)}.sdx-in.t-adj:focus-within,.sdx-in.t-adj.has{border-color:var(--cadj);background:var(--tadj)}
  .sdx-pv{display:flex;align-items:center;gap:8px;font-size:14px;min-height:22px;flex-wrap:wrap}.sdx-pv b{font-size:16px}.sdx-pv .p{color:var(--cin)}.sdx-pv .n{color:var(--cret)}.sdx-pv .a{color:var(--cadj)}
  .sdx-go{min-height:46px;border-radius:12px;border:0;font:800 15px inherit;font-family:inherit;color:#fff;cursor:pointer;background:var(--cin)}
  .sdx-go.t-ret{background:var(--cret)}.sdx-go.t-wst{background:var(--cwst)}.sdx-go.t-adj{background:var(--cadj)}.sdx-go:disabled{opacity:.4;cursor:default}
  html.dark .sdx-go{color:#10130f}
  .sdx textarea{width:100%;box-sizing:border-box;min-height:64px;border:1px solid var(--line);border-radius:12px;padding:10px 12px;font:inherit;font-size:14.5px;background:var(--card);color:var(--ink);resize:vertical}
  .sdx-log{display:flex;flex-direction:column}
  .sdx-log .r{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:8px;align-items:center;padding:7px 0;border-top:1px dashed var(--line);font-size:13.5px}
  .sdx-log .r:first-child{border-top:0}.sdx-log .r small{color:var(--mute);font-size:12px;display:block}.sdx-log .r b{white-space:nowrap}.sdx-log .r b.p{color:var(--cin)}.sdx-log .r b.n{color:var(--cret)}.sdx-log .r b.a{color:var(--cadj)}
  .sgx-tg.t-ord{background:rgba(120,120,120,.12);color:var(--mute)}
.sdx .sgx-chip.on{background:var(--tin);border-color:var(--cin);color:var(--cin);font-weight:700}
  .sdx .t-ret~.sgx-why .sgx-chip.on,.sdx .sgx-why.w-ret .sgx-chip.on{background:var(--tret);border-color:var(--cret);color:var(--cret)}.sdx .sgx-why.w-wst .sgx-chip.on{background:var(--twst);border-color:var(--cwst);color:var(--cwst)}
  .sdx-more{border:1px solid var(--line);border-radius:14px;background:var(--card);padding:0 14px}
  .sdx-more summary{list-style:none;cursor:pointer;padding:12px 0;font-weight:700;font-size:14px;display:flex;align-items:center;gap:6px;color:var(--mute)}.sdx-more summary::-webkit-details-marker{display:none}
  .sdx-more summary i{font-style:normal;margin-left:auto;transition:transform .15s}.sdx-more[open] summary i{transform:rotate(180deg)}
  .sdx-mi{padding:10px 0;border-top:1px dashed var(--line);display:flex;flex-direction:column;gap:8px;font-size:14px}
  .sdx-mi .lab{font-weight:700;font-size:13.5px}.sdx-mi .lab small{font-weight:500;color:var(--mute)}
  .sdx-row{display:flex;gap:8px;align-items:center}.sdx-row input{flex:1;min-width:0;height:40px;border:1px solid var(--line);border-radius:10px;padding:0 10px;font:inherit;font-size:14.5px;background:var(--card);color:var(--ink)}
  .sdx-del{display:flex;align-items:center;gap:8px;color:var(--cret);font-weight:700}
  .sdx-pick{display:flex;align-items:center;gap:10px;justify-content:space-between;margin-bottom:4px}.sdx-pick b{font-size:16px}.sdx-pick select{flex:1;max-width:240px;min-width:0;height:40px;border:1px solid var(--line);border-radius:10px;padding:0 10px;font:inherit;font-size:14.5px;background:var(--card);color:var(--ink)}
  .sdx-hint{margin:0 0 10px;font-size:12.5px;color:var(--mute)}
  #stkedit.pv-new{background:transparent;border:0;box-shadow:none;padding:4px 0}
  .pv-new{outline:2px dashed #b86b00;outline-offset:6px;border-radius:14px}`;
  document.head.appendChild(css);
  const ban = document.createElement('div'); ban.className = 'pv-banner'; ban.textContent = '미리보기 · 예시 품목 · 재고 수정 창만 새 모양'; document.body.appendChild(ban);
  const M = { in: ['입고', '농장→가게', '입고 완료'], ret: ['반송', '가게→농장', '반송 완료'], wst: ['폐기', '버림', '폐기 완료'], adj: ['맞추기', '세어 본 숫자', '재고 맞추기'] };
  const S = { key: '', mode: 'in', v: '', why: '잎 시듦' };
  const LOG = [['in', '+2kg', '12/7(월) 입고', 'staff1', 'p'], ['ord', '−500g', '12/8(화) 오전 주문', '', 'n'], ['wst', '−200g', '12/6(토) 폐기 · 잎 시듦', '사장님', 'n'], ['adj', '3kg으로', '12/5(금) 재고 맞추기', '사장님', 'a'], ['ret', '−300g', '12/4(목) 반송 · 벌레', 'staff1', 'n']];
  const parseQ = (t, u) => { t = String(t || '').trim().replace(/\s/g, ''); if (!t) return 0; const m = t.match(/^([\d.]+)(kg|g)?$/i); if (!m) return NaN; const n = parseFloat(m[1]); if (u === 'g' || u === 'kg') return m[2] && m[2].toLowerCase() === 'g' ? n : n * 1000; return n; };
  const show = (u, v) => { try { return stkShow(u, v); } catch (e) { return v + u; } };
  function itemOf(key) { try { return stkCompute().items.find(x => x.key === key); } catch (e) { return null; } }
  function html() { const x = itemOf(S.key), u = x ? sgUnit(x) : 'g', cur = x && x.cur !== null ? x.cur : 0, w = stkIsW(u);
    const q = parseQ(S.v, u), ok = q > 0 || (S.mode === 'adj' && q === 0 && S.v !== ''), after = S.mode === 'adj' ? q : S.mode === 'in' ? cur + q : cur - q;
    const days = x && x.avg > 0 ? Math.floor(cur / x.avg) : null, st = cur <= 0 ? ['out', '품절'] : x && x.low ? ['lo', '부족'] : ['ok', days !== null ? '약 ' + days + '일치' : '넉넉'];
    const pv = !S.v ? '<span style="color:var(--mute)">숫자를 적으면 바뀔 재고가 미리 보여요</span>' : isNaN(q) ? '<span class="n">숫자를 확인해 주세요 (예: ' + (w ? '2kg · 500g' : '3') + ')</span>'
      : `<span>${esc(show(u, cur))}</span><span>→</span><b class="${S.mode === 'in' ? 'p' : S.mode === 'adj' ? 'a' : 'n'}">${esc(show(u, Math.max(0, after)))}</b><span style="color:var(--mute)">(${S.mode === 'adj' ? (after - cur >= 0 ? '+' : '−') + esc(show(u, Math.abs(after - cur))) : (S.mode === 'in' ? '+' : '−') + esc(show(u, q))})</span>${after < 0 ? '<span class="n">· 재고보다 많아요</span>' : ''}`;
    return `<div class="sgx sdx pv-new">
      <div class="sdx-top"><div class="sdx-now"><small>지금 재고</small><b>${esc(show(u, cur))}</b><span class="sdx-st ${st[0]}">${st[1]}</span></div>
        <div class="sdx-sub"><span>오늘 주문 −${esc(show(u, x && x.today || 500))}</span><span>안전재고 ${esc(show(u, 4000))}</span><span>단위 ${esc(u === 'g' ? 'kg · g' : u)}</span></div></div>
      <div class="sdx-card"><div class="sdx-h"><b>재고 바꾸기</b><small>재고 표와 같은 방법이에요</small></div>
        <div class="sgx-modes" role="radiogroup" aria-label="무엇을 할까요">${Object.keys(M).map(k => `<button type="button" role="radio" aria-checked="${S.mode === k}" class="sgx-mode iczno t-${k}${S.mode === k ? ' on' : ''}" data-sdm="${k}"><b>${M[k][0]}</b><small>${M[k][1]}</small></button>`).join('')}</div>
        <label class="sdx-in t-${S.mode}${S.v ? ' has' : ''}"><input id="sdx-q" inputmode="${w ? 'text' : 'decimal'}" autocomplete="off" value="${esc(S.v)}" placeholder="${S.mode === 'adj' ? '실제로 세어 본 재고 (예: ' + (w ? '3.4kg' : '12') + ')' : '얼마나? (예: ' + (w ? '2kg · 500g' : '3') + ')'}" aria-label="${M[S.mode][0]} 수량">${w ? '' : `<em>${esc(u)}</em>`}</label>
        ${S.mode === 'ret' || S.mode === 'wst' ? `<div class="sgx-why w-${S.mode}" role="radiogroup" aria-label="왜요">${SG_WHY.map(k => `<button type="button" role="radio" aria-checked="${S.why === k}" class="sgx-chip iczno${S.why === k ? ' on' : ''}" data-sdw="${k}">${k}</button>`).join('')}</div>` : ''}
        <div class="sdx-pv" id="sdx-pv">${pv}</div>
        <button type="button" class="sdx-go iczno t-${S.mode}" data-sdgo ${ok && after >= 0 ? '' : 'disabled'}>${M[S.mode][2]}</button></div>
      <div class="sdx-card"><div class="sdx-h"><b>메모</b><small>저절로 저장돼요</small></div><textarea placeholder="이 품목에 남길 메모 (예: 하우스 2번 · 다음 주 수확 많음 · 잎 작음)" aria-label="품목 메모"></textarea></div>
      <div class="sdx-card"><div class="sdx-h"><b>최근 기록</b><small>이 품목만</small></div><div class="sdx-log">${LOG.map(([t, v, d, by, c]) => `<div class="r"><em class="sgx-tg t-${t}">${t === 'ord' ? '주문' : SG_T[t]}</em><span>${esc(d)}${by ? `<small>${esc(by)}</small>` : ''}</span><b class="${c}">${esc(v)}</b></div>`).join('')}</div></div>
      <details class="sdx-more"><summary>⚙ 이름 · 단위 · 주문 연결 · 지우기 <i aria-hidden="true">▾</i></summary>
        <div class="sdx-mi"><span class="lab">이름 바꾸기 <small>(관리자) 지금까지 빠지던 주문은 바꾼 이름에서 계속 빠져요</small></span><div class="sdx-row"><input placeholder="새 이름 (예: 애플민트 작은잎)" aria-label="새 이름"><button type="button" class="btn iczno" data-sdt="이름을 바꿨어요">바꾸기</button></div></div>
        <div class="sdx-mi"><span class="lab">단위 <small>kg · g은 무게(주문 g만큼 빠짐), 나머지는 개수</small></span><div class="sgx-why">${['kg · g', '개', '팩', '송이', '박스'].map(k => `<button type="button" class="sgx-chip iczno${k === (u === 'g' ? 'kg · g' : u) ? ' on' : ''}" data-sdt="단위를 ${k}(으)로 (미리보기)">${k}</button>`).join('')}<button type="button" class="sgx-chip" data-sdt="새 단위 넣기 (미리보기)">＋</button></div></div>
        <div class="sdx-mi"><span class="lab">주문 연결 확인 <small>주문이 이 재고에서 안 빠질 때</small></span><button type="button" class="btn iczno" data-sdt="최근 주문 연결을 확인해요 (미리보기)" style="align-self:flex-start">확인하기</button></div>
        <div class="sdx-mi"><div class="sdx-del"><button type="button" class="ibtn ibtn-bad" id="sdx-del" aria-label="품목 지우기" title="품목 지우기"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>품목 지우기</div></div>
      </details></div>`; }
  let INL = false;   // 편집(✎) 모드: 재고 표 위 칸에 같은 새 모양
  function inlBox() { const p = $('stkedit'); if (!p) return null; let b = $('sdx-inl'); if (!b) { b = document.createElement('div'); b.id = 'sdx-inl'; p.appendChild(b); } [...p.children].forEach(c => { if (c !== b) c.style.display = 'none'; }); return b; }
  function pickHtml() { let L = []; try { L = stkCompute().items.map(x => x.key); } catch (e) {} return `<div class="sdx-pick"><b>재고 수정</b><select data-sdpick aria-label="품목 고르기"><option value="">품목 고르기</option>${L.map(k => `<option${k === S.key ? ' selected' : ''}>${esc(k)}</option>`).join('')}</select></div><p class="sdx-hint">위 표에서 품목을 눌러도 바뀌어요</p>`; }
  function draw() { const a = document.activeElement, keep = a && a.id === 'sdx-q' ? a.selectionStart : null;
    const d = $('stkd-b'), i = INL ? inlBox() : null;
    if (INL && i) { if (d) d.innerHTML = ''; i.innerHTML = pickHtml() + (S.key ? html() : '<p class="sdx-hint" style="padding:18px 4px">품목을 고르면 재고를 바꿀 수 있어요</p>'); }
    else if (d) { if ($('sdx-inl')) $('sdx-inl').innerHTML = ''; d.innerHTML = html(); }
    if (keep !== null && $('sdx-q')) { const q = $('sdx-q'); q.focus(); try { q.setSelectionRange(keep, keep); } catch (e) {} } }
  const _setEdit = stkSetEdit;
  stkSetEdit = function (on, key) { INL = false; _setEdit(on, key); INL = !!on; const p = $('stkedit'); if (!on) { if ($('sdx-inl')) $('sdx-inl').innerHTML = ''; return; } if (key) S.key = key; S.v = ''; p.classList.add('pv-new'); draw(); setTimeout(() => { try { document.activeElement && document.activeElement.blur(); } catch (e) {} }, 260); };
  document.addEventListener('change', e => { if (e.target.dataset && e.target.dataset.sdpick !== undefined) { S.key = e.target.value; S.v = ''; draw(); } });
  document.addEventListener('click', e => { const t = e.target.closest('.sg-tile[data-stkpick],[data-sgopen]'); if (!t || !INL) return; e.preventDefault(); e.stopPropagation(); S.key = t.dataset.stkpick || t.dataset.sgopen; S.v = ''; draw(); $('stkedit').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, true);
  document.addEventListener('input', e => { if (e.target.id === 'sdx-q') { S.v = e.target.value; const pv = $('sdx-pv'); const tmp = document.createElement('div'); tmp.innerHTML = html(); pv.innerHTML = tmp.querySelector('#sdx-pv').innerHTML; const go = document.querySelector('[data-sdgo]'); go.disabled = tmp.querySelector('[data-sdgo]').disabled; e.target.closest('.sdx-in').classList.toggle('has', !!S.v); } });   // 칠 때는 칸을 다시 그리지 않아요
  document.addEventListener('click', e => { const t = e.target.closest('[data-sdm],[data-sdw],[data-sdgo],[data-sdt],#sdx-del'); if (!t) return; e.preventDefault(); e.stopPropagation();
    if (t.dataset.sdm) { S.mode = t.dataset.sdm; draw(); setTimeout(() => $('sdx-q').focus(), 30); }
    else if (t.dataset.sdw) { S.why = t.dataset.sdw; draw(); }
    else if (t.dataset.sdgo !== undefined) { const x = itemOf(S.key), u = x ? sgUnit(x) : 'g'; shareToast(M[S.mode][2] + ' · ' + S.key + ' ' + (S.mode === 'adj' ? show(u, parseQ(S.v, u)) + '으로' : show(u, parseQ(S.v, u))) + ' (미리보기)'); S.v = ''; draw(); }
    else if (t.id === 'sdx-del') { if (confirmTap(t, 'sdxdel', '한 번 더 누르면 품목을 지워요 (미리보기)')) shareToast('미리보기라 지우지 않아요'); }
    else shareToast(t.dataset.sdt); }, true);
  function seed() { const add = (id, name, base, unit) => { if (!stock[id]) stock[id] = { name, base, unit, adj: [] }; };
    add('pv_a', '로즈마리', 3000, 'g'); add('pv_b', '애플민트 보통잎', 2500, 'g'); add('pv_c', '타임', 800, 'g'); add('pv_d', '자스민', 4, '팩'); add('pv_e', '식용꽃 혼합', 6, '팩'); add('pv_f', '스피아민트', 1200, 'g'); }
  function go() { try { seed(); const t = document.querySelector('.tab[data-t=stock]'); if (t) t.click(); try { subSet('stock', 'cur', true); } catch (e) {} renderStock(); setTimeout(() => stkDrawerOpen('로즈마리'), 400); } catch (e) { console.error(e); } }
  if (document.readyState === 'complete') setTimeout(go, 1200); else addEventListener('load', () => setTimeout(go, 1200));
})();
