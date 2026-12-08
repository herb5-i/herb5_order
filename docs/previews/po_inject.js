// 미리보기 전용: 진짜 사이트(src/index.html)에 예시 데이터 + '발주 → 입고' 상자만 덧붙여요. 사이트 원래 모양은 그대로예요.
(() => {
  const DAY = 864e5, kd = (off) => { const d = new Date(Date.now() + 9 * 3600e3 + off * DAY); return d.toISOString().slice(0, 10); };
  const W = '일월화수목금토', lab = s => { const [y, m, d] = s.split('-').map(Number); return m + '/' + d + '(' + W[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] + ')'; };
  const dd = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
  const today = kd(0);
  // 예시 발주 (가짜) — 들어온 날은 품목마다: 날짜 · null(아직)
  const JOBS = [
    { id: 'pv4', at: kd(0), due: kd(1), st: 'wait', by: '사장님', items: [['자스민 100잎', 6, '팩'], ['식용꽃 혼합', 5, '팩']] },
    { id: 'pv3', at: kd(-1), due: kd(0), st: 'done', by: 'staff1', items: [['로즈마리', 2000, 'g'], ['애플민트 보통잎', 3000, 'g'], ['딜', 500, 'g']] },
    { id: 'pv2', at: kd(-4), due: kd(-1), st: 'done', by: '사장님', items: [['식용꽃 혼합', 4, '팩'], ['비올라', 3, '팩'], ['나스터튬잎', 1000, 'g']] },
    { id: 'pv1', at: kd(-7), due: kd(-6), st: 'done', by: 'staff1', items: [['로즈마리', 3000, 'g'], ['타임', 1000, 'g'], ['자스민 100잎', 5, '팩'], ['스피아민트', 1000, 'g']] }
  ];
  const ARR = { pv3: { '로즈마리': null, '애플민트 보통잎': null, '딜': null }, pv2: { '식용꽃 혼합': kd(-1), '비올라': kd(-1), '나스터튬잎': null }, pv1: { '로즈마리': kd(-5), '타임': kd(-5), '자스민 100잎': kd(-1), '스피아민트': kd(-1) } };
  const st = j => { if (j.st === 'wait') return 'rsv'; const A = ARR[j.id] || {}, left = j.items.filter(i => !A[i[0]]).length; return !left ? 'ok' : today > j.due ? 'late' : 'wt'; };
  const TAG = { rsv: ['예약', 'po'], wt: ['기다림', 'w'], late: ['늦음', 'l'], ok: ['다 옴', 'k'] };
  const q = (v, u) => { try { return stkShow(u, v); } catch (e) { return v + u; } };
  function jobHtml(j) {
    const s = st(j), A = ARR[j.id] || {}, got = j.items.filter(i => A[i[0]]), left = j.items.length - got.length;
    const sub = s === 'rsv' ? lab(j.due) + ' 아침 입고 칸에 들어가요'
      : s === 'ok' ? '다 들어옴 ' + lab([...got.map(i => A[i[0]])].sort().pop()) + ' · ' + dd(j.at, [...got.map(i => A[i[0]])].sort().pop()) + '일 걸림'
      : '예정 ' + lab(j.due) + (got.length ? ' · ' + got.length + '품목 들어옴' : '') + ' · ' + left + '품목 ' + (s === 'late' ? dd(j.due, today) + '일 늦음' : '기다림');
    const items = j.items.map(([k, v, u]) => { const a = A[k]; return `<li><span>${esc(k)}</span><span class="pv-q">${esc(q(v, u))}</span><span class="pv-s ${s === 'rsv' ? 'po' : a ? 'k' : s === 'late' ? 'l' : 'w'}">${s === 'rsv' ? '예약' : a ? '✓ ' + lab(a) : s === 'late' ? dd(j.due, today) + '일 늦음' : '기다림'}</span></li>`; }).join('');
    return `<details class="pv-j"${s === 'late' || s === 'wt' ? ' open' : ''}><summary><em class="sgx-tg pv-${TAG[s][1]}">${TAG[s][0]}</em><span class="k">${lab(j.at.slice(0, 10))} 발주 · ${j.items.length}품목<small>${esc(sub)}</small></span><i aria-hidden="true">▾</i></summary><ul>${items}</ul>
      ${s === 'rsv' ? `<div class="sgx-db"><button type="button" class="btn sm" data-pvx>예약 취소</button></div>` : s !== 'ok' ? `<div class="sgx-db"><button type="button" class="btn sm" data-pvdue="${j.id}">예정일 바꾸기</button><button type="button" class="btn sm" data-pvcopy="${j.id}">남은 것 복사</button></div>` : ''}</details>`;
  }
  function leadHtml() { const M = {}; JOBS.forEach(j => { const A = ARR[j.id] || {}; j.items.forEach(([k]) => { if (A[k]) (M[k] = M[k] || []).push(dd(j.at.slice(0, 10), A[k])); }); });
    const L = Object.entries(M).map(([k, a]) => [k, a.reduce((x, y) => x + y, 0) / a.length]).sort((a, b) => b[1] - a[1]);
    return `<details class="pv-lead"><summary>🕒 품목별 보통 걸리는 날 <i aria-hidden="true">▾</i></summary><ul>${L.map(([k, v]) => `<li><span>${esc(k)}</span><b>${v.toFixed(1)}일</b></li>`).join('')}</ul></details>`; }
  function boxHtml() { const S = JOBS.map(st), nw = S.filter(s => s === 'wt').length, nl = S.filter(s => s === 'late').length;
    return `<div class="pv-box"><div class="sgx-dh"><b>🚚 발주 → 입고</b><span class="sgx-tags">${nl ? `<em class="sgx-tg pv-l">늦음 ${nl}</em>` : ''}${nw ? `<em class="sgx-tg pv-w">기다림 ${nw}</em>` : ''}</span></div><div class="pv-list">${JOBS.map(jobHtml).join('')}</div>${leadHtml()}</div>`; }
  // 들어올 날 고르기: [발주하기] 위 문장 속 '내일 아침'을 고르는 칸으로
  const DUE = [['1', '내일 아침'], ['2', '모레 아침'], ['mon', '다음 주 월요일 아침'], ['pick', '날짜 고르기…']];
  let dueSel = '1';
  const css = document.createElement('style');
  css.textContent = `.pv-banner{position:fixed;left:50%;top:8px;transform:translateX(-50%);z-index:9999;background:#b86b00;color:#fff;font-size:13px;font-weight:700;border-radius:99px;padding:5px 14px;box-shadow:0 4px 12px rgba(0,0,0,.2);pointer-events:none;white-space:nowrap}
  .pv-box{margin-top:14px;padding-top:12px;border-top:1px dashed var(--line);outline:2px dashed #b86b00;outline-offset:6px;border-radius:4px}
  .pv-list{display:flex;flex-direction:column;gap:6px}
  .pv-j{border:1px solid var(--line);border-radius:12px;padding:0 10px;background:var(--card)}
  .pv-j summary{display:flex;align-items:center;gap:8px;padding:9px 0;cursor:pointer;list-style:none}.pv-j summary::-webkit-details-marker{display:none}
  .pv-j summary .k{flex:1;font-size:14px;font-weight:700}.pv-j summary .k small{display:block;font-weight:500;color:var(--mute);font-size:12.5px}
  .pv-j summary i,.pv-lead summary i{font-style:normal;color:var(--mute);transition:transform .15s}.pv-j[open] summary i,.pv-lead[open] summary i{transform:rotate(180deg)}
  .pv-j ul,.pv-lead ul{list-style:none;margin:0 0 8px;padding:0;font-size:13.5px}
  .pv-j li,.pv-lead li{display:flex;gap:8px;padding:5px 0;border-top:1px dashed var(--line)}.pv-j li span:first-child,.pv-lead li span{flex:1}
  .pv-q{color:var(--mute);white-space:nowrap}.pv-s{font-weight:700;white-space:nowrap;font-size:12.5px}
  .pv-s.k{color:#2f7d55}.pv-s.w{color:#d97706}.pv-s.l{color:#c2410c}.pv-s.po{color:#6b4bd1}
  html.dark .pv-s.k{color:#6cc28f}html.dark .pv-s.w{color:#f2a600}html.dark .pv-s.l{color:#ff8a65}html.dark .pv-s.po{color:#a08af0}
  .sgx-tg.pv-w{background:#fff4e2;color:#b45309}.sgx-tg.pv-l{background:#fde8e1;color:#c2410c}.sgx-tg.pv-k{background:#e9f4ee;color:#2f7d55}.sgx-tg.pv-po{background:#efeafd;color:#6b4bd1}
  html.dark .sgx-tg.pv-w{background:#2e2512;color:#f2a600}html.dark .sgx-tg.pv-l{background:#3a201a;color:#ff8a65}html.dark .sgx-tg.pv-k{background:#1f3328;color:#6cc28f}html.dark .sgx-tg.pv-po{background:#2a2440;color:#a08af0}
  .pv-j .sgx-db{margin:0 0 10px}
  .pv-lead{margin-top:8px}.pv-lead summary{font-size:13.5px;font-weight:700;color:var(--mute);cursor:pointer;list-style:none;padding:6px 0}.pv-lead summary::-webkit-details-marker{display:none}
  .pv-due{font:inherit;font-weight:700;color:inherit;border:1px solid var(--line);border-radius:8px;background:var(--card);padding:2px 6px;max-width:100%}
  .pv-hl{outline:2px dashed #b86b00;outline-offset:1px;border-radius:6px;margin:0 3px}`;
  document.head.appendChild(css);
  const ban = document.createElement('div'); ban.className = 'pv-banner'; ban.textContent = '미리보기 · 예시 발주 · 주황 점선이 새로 생기는 곳'; document.body.appendChild(ban);
  function seed() {
    const add = (id, name, base, unit) => { if (!stock[id]) stock[id] = { name, base, unit, adj: [] }; };
    add('pv_a', '로즈마리', 3000, 'g'); add('pv_b', '애플민트 보통잎', 2500, 'g'); add('pv_c', '타임', 800, 'g'); add('pv_d', '자스민 100잎', 4, '팩'); add('pv_e', '식용꽃 혼합', 6, '팩'); add('pv_f', '스피아민트', 1200, 'g'); add('pv_g', '비올라', 3, '팩'); add('pv_h', '나스터튬잎', 400, 'g'); add('pv_i', '딜', 300, 'g');
    stock[PO_ID] = { kind: 'order', name: '__order', sf: { '로즈마리': 4000, '자스민 100잎': 8 }, po: { '타임': 1000, '스피아민트': 1000 }, jobs: JOBS.filter(j => j.st === 'wait').map(j => ({ id: j.id, at: j.at + 'T01:00:00Z', due: j.due, st: 'wait', by: j.by, items: j.items.map(([key, v, unit]) => ({ key, v, unit })) })) };
  }
  // 사이트 함수에 살짝 덧붙이기 (원래 모양은 그대로, 상자 하나 + 고르는 칸 하나만)
  const _wait = poWaitHtml; poWaitHtml = function () { return boxHtml(); };
  const _side = poSideHtml; poSideHtml = function () { let h = _side(); h = h.replace(/(📦 \[발주하기\]를 누르면 )<b>[^<]*<\/b>/, (m, a) => a + `<select class="pv-due pv-hl" aria-label="들어올 날">${DUE.map(([v, l]) => `<option value="${v}"${v === dueSel ? ' selected' : ''}>${l}</option>`).join('')}</select>`); return h; };
  document.addEventListener('change', e => { if (e.target.classList && e.target.classList.contains('pv-due')) { dueSel = e.target.value; shareToast(dueSel === 'pick' ? '날짜 고르는 달력이 떠요 (미리보기)' : e.target.selectedOptions[0].text + '에 입고 칸에 들어가게 발주해요'); } });
  document.addEventListener('click', e => { const t = e.target.closest('[data-pvx],[data-pvdue],[data-pvcopy]'); if (!t) return; e.preventDefault(); e.stopPropagation();
    shareToast(t.dataset.pvx !== undefined ? '예약 취소 (미리보기라 그대로 둬요)' : t.dataset.pvdue ? '예정일을 고르는 달력이 떠요 (미리보기)' : '남은 품목을 복사했어요 · 농장 카톡에 붙여 넣어요'); }, true);
  function go() { try { seed(); const t = document.querySelector('.tab[data-t=stock]'); if (t) t.click(); try { subSet('stock', 'cur', true); } catch (e) {} sgMode = 'po'; renderStock(); setTimeout(() => { const b = document.getElementById('sgx-done'); if (b) b.scrollIntoView({ block: 'start' }); window.scrollTo(0, 0); }, 300); } catch (e) { console.error(e); } }
  if (document.readyState === 'complete') setTimeout(go, 1200); else addEventListener('load', () => setTimeout(go, 1200));
})();
