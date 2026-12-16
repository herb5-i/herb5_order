// 허브다섯메 ERP · 매출분석 '한눈에 보기' 10가지 (사용자 요청 2026-12-16 '전부 다 넣고 점검 · 한눈에')
// - 자료: erp/ana.json {mon: 달 매출, days: 하루 매출(from부터), bm: 달 → 거래처 → [매출, 주문 횟수], gm: 달 → 품목 묶음 매출, pay: 달 입금, open: 처음 미수}
//   sample: true면 '예시 자료' 꼬리표 (tools/erp_sample_ana.py가 만든 지어낸 숫자)
// - 자리: 매출분석 탭 달력 아래 #erp-ax[data-keep] (dc.js가 안 건드려요) · 기간은 그 달력(state.cb.ana = 달 번호 a · b)을 따라가요
// - 10가지: ①이번 달 예상 ②목표 ③요일 · 날짜 히트맵 ④왜 바뀌었는지 ⑤거래처 몰림 ⑥새 · 다시 온 · 끊긴 거래처
//   ⑦매출 vs 입금 ⑧품목 묶음 비중 ⑨주마다 작년 같은 주 · 성수기 ⑩요약 4칸 + 엑셀 · 이미지
(function () {
  if (window.__erpAx) return; window.__erpAx = 1;
  const SLOT = '#erp-ax', SRC = 'ana.json', GK = 'erp_ana_goal';
  const S = { d: null, err: '', fm: null, cmp: 'm', day: null, msg: '', key: '', gEdit: false };
  const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf = n => Math.round(n).toLocaleString('en-US');
  const man = n => { const a = Math.abs(n); return (n < 0 ? '−' : '') + (a >= 1e8 ? (Math.round(a / 1e6) / 100) + '억' : nf(a / 1e4) + '만'); };
  const sg = n => (n > 0 ? '+' : n < 0 ? '' : '±') + man(n);
  const pct = (a, b) => b ? Math.round((a / b - 1) * 1000) / 10 : null;
  const pf = p => p == null ? '—' : (p > 0 ? '+' : p < 0 ? '−' : '') + Math.abs(p) + '%';
  const DAY = 864e5, WD = ['일', '월', '화', '수', '목', '금', '토'];
  const dp = s => new Date(s + 'T00:00:00'), ds = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const ymI = k => +k.slice(0, 4) * 12 + (+k.slice(5, 7) - 1), ymK = i => Math.floor(i / 12) + '-' + String(i % 12 + 1).padStart(2, '0');
  const ymL = k => (+k.slice(2, 4)) + '년 ' + (+k.slice(5, 7)) + '월', mL = k => (+k.slice(5, 7)) + '월';
  const mEnd = k => new Date(+k.slice(0, 4), +k.slice(5, 7), 0).getDate();
  const GC = ['#E08A5E', '#4F9A6A', '#2F6FA8'];            // 식용꽃 · 허브 · 특수잎
  const FC = { k: '#9CC2E6', r: '#4F9A6A', n: '#2F6FA8', s: '#C9D2DC', l: '#D9645A' };   // 계속 · 다시 온 · 새 · 자료 시작 · 끊긴
  const HOL = new Set(['2026-12-25', '2027-01-01']);

  // ---------- 자료 ----------
  function prep(D) {   // 하루 표 · 달 목록 · 미수 잔액
    const t0 = dp(D.from); D._d = D.days.map((v, i) => { const d = new Date(t0.getTime() + i * DAY); return { k: ds(d), v, w: d.getDay() }; });
    D._dk = {}; D._d.forEach(x => { D._dk[x.k] = x; });
    D._m = Object.keys(D.mon).sort();
    let b = D.open; D._bal = {}; D._m.forEach(k => { b += D.mon[k] - (D.pay[k] || 0); D._bal[k] = b; });
    // 거래처 흐름 (자료 전체 순서대로)
    const seen = new Set(); D._fl = {};
    D._m.forEach((k, i) => { const cur = D.bm[k] || {}, pv = i ? D.bm[D._m[i - 1]] || {} : null, f = { k: 0, r: 0, n: 0, s: 0, l: 0, nn: [], rn: [], ln: [] };
      Object.keys(cur).forEach(b => { const v = cur[b][0]; if (!pv) { f.s += v; } else if (pv[b]) f.k += v; else if (seen.has(b)) { f.r += v; f.rn.push(+b); } else { f.n += v; f.nn.push(+b); } });
      if (pv) Object.keys(pv).forEach(b => { if (!cur[b]) { f.l += pv[b][0]; f.ln.push(+b); } });
      Object.keys(cur).forEach(b => seen.add(b)); D._fl[k] = f; });
    return D;
  }
  const LAST = () => S.d.to.slice(0, 7), CUT = () => +S.d.to.slice(8, 10);
  const isPart = k => k === LAST() && CUT() < mEnd(k);
  const mdays = k => S.d._d.filter(x => x.k.slice(0, 7) === k);
  const cut = (k, n) => mdays(k).reduce((s, x) => s + (+x.k.slice(8) <= n ? x.v : 0), 0);
  function range() {
    const D = S.d, lo = ymI(D._m[0]), hi = ymI(D._m[D._m.length - 1]); let a = 2025 * 12, b = 2026 * 12 + 11;
    try { const c = window.__st && window.__st(); const r = c && c.cb && c.cb.ana; if (r) { if (r.a != null) a = r.a; if (r.p) b = a; else if (r.b != null) b = r.b; } } catch (e) {}
    if (b < a) [a, b] = [b, a];
    const out = []; for (let i = Math.max(a, lo); i <= Math.min(b, hi); i++) out.push(ymK(i));
    return { a: ymK(a), b: ymK(b), M: out };
  }
  // 같은 날짜까지 맞춘 비교 기준 (이번 달이 아직 안 끝났으면 기준 달도 같은 날까지)
  function base(F, kind) {
    const D = S.d, B = kind === 'y' ? ymK(ymI(F) - 12) : ymK(ymI(F) - 1); if (!D.mon[B]) return null;
    const part = isPart(F), v = part ? cut(B, CUT()) : D.mon[B];
    return { k: B, v, r: D.mon[B] ? v / D.mon[B] : 1, part };
  }
  // ① 예상 매출
  function fc(F) {
    const D = S.d, n = CUT(), E = mEnd(F), L = mdays(F);
    const soFar = L.reduce((s, x) => s + x.v, 0);
    // 요일 무게 = 최근 8주 요일 평균 (쉬는 날 빼고)
    const last = D._d.slice(-56).filter(x => x.v > 0), ww = [0, 0, 0, 0, 0, 0, 0], wc = [0, 0, 0, 0, 0, 0, 0];
    last.forEach(x => { ww[x.w] += x.v; wc[x.w]++; }); const avg = last.reduce((s, x) => s + x.v, 0) / (last.length || 1);
    const W = ww.map((v, i) => wc[i] ? v / wc[i] / avg : 0);
    let we = 0; L.forEach(x => { if (x.w !== 0) we += W[x.w]; });
    const rest = []; for (let d = n + 1; d <= E; d++) { const k = F + '-' + String(d).padStart(2, '0'), w = new Date(+F.slice(0, 4), +F.slice(5) - 1, d).getDay(); if (w !== 0 && !HOL.has(k)) rest.push({ d, w }); }
    const wr = rest.reduce((s, x) => s + W[x.w], 0), lvl = we ? soFar / we : 0;
    const a = soFar + lvl * wr;
    const l14 = D._d.slice(-14).filter(x => x.v > 0), lv2 = l14.reduce((s, x) => s + x.v / (W[x.w] || 1), 0) / (l14.length || 1), b = soFar + lv2 * wr;
    const LY = ymK(ymI(F) - 12), c = D.mon[LY] && cut(LY, n) ? soFar / cut(LY, n) * D.mon[LY] : null;
    const all = [a, b, c].filter(x => x != null);
    return { soFar, est: a, lo: Math.min(...all), hi: Math.max(...all), rest, W, lvl, n, E, c, b };
  }
  // ② 목표
  const goals = () => { try { return JSON.parse(localStorage.getItem(GK) || '{}') || {}; } catch (e) { return {}; } };
  function goalOf(k) { const g = goals(); if (g[k] > 0) return { v: g[k], own: true }; const ly = S.d.mon[ymK(ymI(k) - 12)]; return ly ? { v: ly, own: false } : null; }

  // ---------- 그리기 ----------
  const root = document.createElement('section'); root.className = 'ax'; root.setAttribute('aria-label', '매출 한눈에 보기');
  const IC = { x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13l6 6M15 13l-6 6"/></svg>',
    i: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/></svg>' };
  const num = n => `<span class="ax-n" aria-hidden="true">${n}</span>`;
  const card = (n, t, sub, body, cls) => `<div class="ax-card${cls ? ' ' + cls : ''}"><h3>${num(n)}${t}${sub ? `<small>${sub}</small>` : ''}</h3>${body}</div>`;

  function tiles(F, M) {
    const D = S.d, part = isPart(F), v = D.mon[F], bm = base(F, 'm'), by = base(F, 'y'), f = part ? fc(F) : null;
    const nb = Object.keys(D.bm[F] || {}).length, no = Object.values(D.bm[F] || {}).reduce((s, x) => s + x[1], 0);
    const t = (lab, big, sub, cls) => `<div class="ax-tile${cls ? ' ' + cls : ''}"><span>${lab}</span><b>${big}</b><em>${sub}</em></div>`;
    const ch = (b, lab) => { if (!b) return t(lab, '—', '비교할 자료가 없어요'); const p = pct(v, b.v); return t(lab, `<span class="${p >= 0 ? 'up' : 'dn'}">${pf(p)}</span>`, `${sg(v - b.v)}원 · ${ymL(b.k)}${b.part ? ' ' + CUT() + '일까지' : ''} ${man(b.v)}원`); };
    return `<div class="ax-tiles">${t(ymL(F) + ' 매출', man(v) + '원', part ? `${+F.slice(5)}월 ${CUT()}일까지 · ${nb}곳 · ${nf(no)}번 주문` : `${nb}곳 · ${nf(no)}번 주문`)}
${ch(bm, '지난달보다')}${ch(by, '작년 같은 달보다')}
${part ? t('이달 끝 예상', man(f.est) + '원', `약 ${man(f.lo)} ~ ${man(f.hi)}원`, 'hl') : t('고른 기간 합계', man(M.reduce((s, k) => s + D.mon[k], 0)) + '원', `${ymL(M[0])} ~ ${ymL(M[M.length - 1])} · ${M.length}달`, 'hl')}</div>`;
  }

  function cum(F) {   // ① 누적 그래프 (이번 달 실제 · 예상 · 작년 같은 달 · 목표)
    const D = S.d, E = mEnd(F), part = isPart(F), L = mdays(F), LY = ymK(ymI(F) - 12), g = goalOf(F);
    const act = []; let s = 0; for (let d = 1; d <= (part ? CUT() : E); d++) { const x = D._dk[F + '-' + String(d).padStart(2, '0')]; s += x ? x.v : 0; act.push([d, s]); }
    let est = null, f = null; if (part) { f = fc(F); let e = f.soFar; est = [[CUT(), e]]; for (let d = CUT() + 1; d <= E; d++) { const r = f.rest.find(x => x.d === d); if (r) e += f.lvl * f.W[r.w]; est.push([d, e]); } }
    const ly = []; if (D.mon[LY]) { let t = 0; for (let d = 1; d <= mEnd(LY); d++) { const x = D._dk[LY + '-' + String(d).padStart(2, '0')]; t += x ? x.v : 0; ly.push([d, t]); } }
    const mx = Math.max(s, est ? est[est.length - 1][1] : 0, ly.length ? ly[ly.length - 1][1] : 0, g ? g.v : 0) * 1.06 || 1;
    const P = a => a.map(([d, v]) => `${((d - 1) / (E - 1) * 100).toFixed(2)},${(100 - v / mx * 100).toFixed(2)}`).join(' ');
    const svg = `<svg class="ax-ln" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${[25, 50, 75].map(y => `<line x1="0" x2="100" y1="${y}" y2="${y}" class="gd"/>`).join('')}
${g ? `<line x1="0" x2="100" y1="${(100 - g.v / mx * 100).toFixed(2)}" y2="${(100 - g.v / mx * 100).toFixed(2)}" stroke="#B8461F" stroke-dasharray="1.5 1.5"/>` : ''}
${ly.length ? `<polyline points="${P(ly)}" stroke="#9AA7B5" stroke-dasharray="3 2"/>` : ''}${est ? `<polyline points="${P(est)}" stroke="#2F6FA8" stroke-dasharray="2.5 1.8"/>` : ''}<polyline points="${P(act)}" stroke="#2F6FA8" stroke-width="2.6"/></svg>`;
    const yl = [1, .5].map(r => `<span style="top:${(100 - r * 100 / 1.06).toFixed(1)}%">${man(mx / 1.06 * r)}</span>`).join('');
    const leg = `<p class="ax-leg"><span><i style="background:#2F6FA8"></i>${part ? CUT() + '일까지 실제' : '실제'}</span>${est ? '<span><i class="ds" style="border-color:#2F6FA8"></i>예상</span>' : ''}${ly.length ? `<span><i class="ds" style="border-color:#9AA7B5"></i>${ymL(LY)}</span>` : ''}${g ? `<span><i class="ds" style="border-color:#B8461F"></i>목표</span>` : ''}</p>`;
    let txt;
    if (part) txt = `<p class="ax-big">${man(f.est)}원<small>쯤 될 것 같아요</small></p><p class="ax-mu">지금 ${man(f.soFar)}원 · 남은 장사 날 ${f.rest.length}일 · 이번 달 흐름 ${man(f.est)} · 최근 2주 흐름 ${man(f.b)}${f.c ? ` · 작년 ${mL(F)} 흐름 ${man(f.c)}` : ''}</p>`;
    else txt = `<p class="ax-big">${man(D.mon[F])}원<small>끝난 달이에요</small></p><p class="ax-mu">${ly.length ? `${ymL(LY)} ${man(D.mon[LY])}원보다 ${pf(pct(D.mon[F], D.mon[LY]))}` : '작년 같은 달 자료는 없어요'}</p>`;
    return card(1, part ? `${mL(F)} 예상 매출` : `${ymL(F)} 매출 흐름`, '날마다 쌓인 매출', txt + `<div class="ax-lw"><div class="ax-yl">${yl}</div>${svg}<div class="ax-xl"><span>1일</span><span>${Math.round(E / 2)}일</span><span>${E}일</span></div></div>` + leg);
  }

  function goal(F) {
    const D = S.d, g = goalOf(F), v = D.mon[F], part = isPart(F);
    const ed = `<div class="ax-ged"${S.gEdit ? '' : ' hidden'}><label>목표 <input type="text" inputmode="numeric" data-ax="gin" value="${g ? Math.round(g.v / 1e4) : ''}" aria-label="${ymL(F)} 목표 (만 원)"> 만 원</label><button type="button" class="ax-btn pri" data-ax="gsv">저장</button>${g && g.own ? '<button type="button" class="ax-btn" data-ax="gdf">작년 같은 달로</button>' : ''}<button type="button" class="ax-btn" data-ax="gx">그만</button></div>`;
    if (!g) return card(2, '목표', ymL(F), `<p class="ax-mu">작년 같은 달 자료가 없어서 기본 목표가 없어요.</p><button type="button" class="ax-btn" data-ax="ged">목표 정하기</button>${ed}`);
    const p = Math.round(v / g.v * 1000) / 10, left = g.v - v;
    let say = '';
    if (part) { const f = fc(F), days = f.rest.length, per = days ? left / days : 0, now = f.soFar / Math.max(1, mdays(F).filter(x => x.v > 0).length);
      say = left <= 0 ? '<p class="ax-ok">벌써 목표를 넘었어요 🎉</p>' : `<p class="ax-mu">남은 ${days}일 동안 <b>하루 ${man(per)}원</b>씩 팔면 돼요 · 지금 하루 평균 ${man(now)}원${per > now ? ` <span class="ax-tag dn">하루 ${man(per - now)}원 더</span>` : ' <span class="ax-tag up">이대로면 돼요</span>'}</p>`; }
    else say = `<p class="${p >= 100 ? 'ax-ok' : 'ax-mu'}">${p >= 100 ? `목표보다 ${man(-left)}원 더 팔았어요 🎉` : `목표까지 ${man(left)}원 모자랐어요`}</p>`;
    const strip = rangeM().slice(-12).map(k => { const gg = goalOf(k); if (!gg) return ''; const q = D.mon[k] / gg.v * 100; return `<button type="button" class="ax-gm${k === F ? ' on' : ''}" data-ax="fm" data-k="${k}" title="${ymL(k)} 목표의 ${Math.round(q)}%"><i style="height:${Math.min(100, q).toFixed(0)}%;background:${q >= 100 ? '#4F9A6A' : q >= 85 ? '#E0A23C' : '#D9645A'}"></i><span>${mL(k)}</span></button>`; }).join('');
    return card(2, '목표', `${ymL(F)} · ${g.own ? '직접 정한 목표' : '기본 = 작년 같은 달'}`, `<div class="ax-gt"><b>${p}%</b><span>${man(v)} / ${man(g.v)}원</span><button type="button" class="ax-btn sm" data-ax="ged" aria-expanded="${S.gEdit}">목표 고치기</button></div>
<div class="ax-pb" role="img" aria-label="목표의 ${p}%"><i style="width:${Math.min(100, p)}%"></i>${part ? `<s style="left:${Math.min(100, fc(F).est / g.v * 100).toFixed(1)}%" title="예상"></s>` : ''}</div>${part ? `<p class="ax-mu sm">▲ 표시 = 이달 끝 예상 ${Math.round(fc(F).est / g.v * 100)}%</p>` : ''}${say}${ed}${strip ? `<div class="ax-gs" aria-label="달마다 목표 달성">${strip}</div><p class="ax-mu sm">초록 = 목표 넘음 · 노랑 = 85% 넘음 · 빨강 = 모자람 · 이 목표는 이 기기에만 저장돼요</p>` : ''}`);
  }

  function heat(F, M) {   // ③ 요일 × 달 + 고른 달 달력
    const D = S.d, rows = M.map(k => { const a = [0, 0, 0, 0, 0, 0, 0], c = [0, 0, 0, 0, 0, 0, 0]; mdays(k).forEach(x => { if (x.v > 0) { a[x.w] += x.v; c[x.w]++; } }); return { k, v: a.map((s, i) => c[i] ? s / c[i] : 0) }; });
    let mx = 0; rows.forEach(r => r.v.forEach(v => { mx = Math.max(mx, v); }));
    const col = v => { if (!v) return ['#F3F6F9', '#9AA7B5']; const a = Math.max(0, (v / mx - .35) / .65); return [`rgba(47,111,168,${(0.1 + a * 0.85).toFixed(2)})`, a > .55 ? '#fff' : '#1C2633']; };
    const O = [1, 2, 3, 4, 5, 6], tot = O.map(w => { let s = 0, n = 0; rows.forEach(r => { if (r.v[w]) { s += r.v[w]; n++; } }); return n ? s / n : 0; }), best = tot.indexOf(Math.max(...tot)), low = tot.indexOf(Math.min(...tot.filter(Boolean)));
    const tbl = `<div class="ax-hmw"><table class="ax-hm"><thead><tr><th scope="col">달</th>${O.map(w => `<th scope="col">${WD[w]}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr class="${r.k === F ? 'cur' : ''}"><th scope="row"><button type="button" data-ax="fm" data-k="${r.k}" aria-pressed="${r.k === F}" aria-label="${ymL(r.k)}"><span class="lf">${ymL(r.k)}</span><span class="ls">${r.k.slice(2, 4)}.${+r.k.slice(5)}</span></button></th>${O.map(w => { const [bg, fg] = col(r.v[w]); return `<td style="background:${bg};color:${fg}" title="${ymL(r.k)} ${WD[w]}요일 하루 평균 ${man(r.v[w])}원">${r.v[w] ? nf(r.v[w] / 1e4) : '·'}</td>`; }).join('')}</tr>`).join('')}</tbody>
<tfoot><tr><th scope="row">평균</th>${O.map((w, i) => `<td class="${i === best ? 'best' : i === low ? 'low' : ''}">${nf(tot[i] / 1e4)}</td>`).join('')}</tr></tfoot></table></div>`;
    // 고른 달 달력
    const L = mdays(F), av = L.filter(x => x.v > 0), am = av.reduce((s, x) => s + x.v, 0) / (av.length || 1), cm = Math.max(...L.map(x => x.v), 1);
    const lead = (new Date(+F.slice(0, 4), +F.slice(5) - 1, 1).getDay() + 6) % 7, E = mEnd(F);
    let cells = ''; for (let i = 0; i < lead; i++) cells += '<span></span>';
    for (let d = 1; d <= E; d++) { const k = F + '-' + String(d).padStart(2, '0'), x = D._dk[k], w = new Date(+F.slice(0, 4), +F.slice(5) - 1, d).getDay();
      if (!x) { cells += `<span class="fu">${d}</span>`; continue; }
      if (!x.v) { cells += `<span class="off" title="${mL(F)} ${d}일 쉼">${d}<small>${w === 0 ? '' : '쉼'}</small></span>`; continue; }
      const a = Math.max(0, (x.v / cm - .3) / .7); cells += `<button type="button" data-ax="day" data-k="${k}" aria-pressed="${S.day === k}" style="background:rgba(47,111,168,${(0.1 + a * 0.85).toFixed(2)});color:${a > .55 ? '#fff' : '#1C2633'}" aria-label="${mL(F)} ${d}일 ${man(x.v)}원">${d}<small>${nf(x.v / 1e4)}</small></button>`; }
    const sx = S.day && S.day.slice(0, 7) === F && D._dk[S.day] ? D._dk[S.day] : null;
    const dsay = sx ? `<p class="ax-mu" role="status"><b>${+S.day.slice(5, 7)}/${+S.day.slice(8)}(${WD[sx.w]})</b> ${man(sx.v)}원 · 이 달 하루 평균 ${man(am)}원보다 ${pf(pct(sx.v, am))}</p>` : `<p class="ax-mu">날짜를 누르면 그날 매출이 나와요 · 이 달 하루 평균 ${man(am)}원</p>`;
    return card(3, '요일 · 날짜별 매출', '하루 평균 · 만 원 · 진할수록 많이', `<p class="ax-mu">가장 잘 팔리는 요일은 <b>${WD[O[best]]}요일</b>(하루 ${man(tot[best])}원), 가장 적은 요일은 <b>${WD[O[low]]}요일</b>(${man(tot[low])}원)이에요</p>${tbl}
<h4 class="ax-h4">${ymL(F)} 날짜별</h4><div class="ax-cal" role="group" aria-label="${ymL(F)} 날짜별 매출">${['월', '화', '수', '목', '금', '토', '일'].map(w => `<b>${w}</b>`).join('')}${cells}</div>${dsay}`);
  }

  function why(F) {   // ④ 왜 바뀌었는지
    const D = S.d, B = base(F, S.cmp), seg = `<div class="ax-seg" role="group" aria-label="무엇과 비교할까요"><button type="button" data-ax="cmp" data-k="m" aria-pressed="${S.cmp === 'm'}">지난달</button><button type="button" data-ax="cmp" data-k="y" aria-pressed="${S.cmp === 'y'}">작년 같은 달</button></div>`;
    if (!B) return card(4, '매출이 왜 바뀌었나요', '', seg + '<p class="ax-mu">비교할 달 자료가 없어요 (자료는 2025년 1월부터예요)</p>');
    const c1 = D.bm[F] || {}, c0 = D.bm[B.k] || {};
    let nw = 0, ls = 0, oe = 0, se = 0; const per = [];
    Object.keys(c1).forEach(b => { if (!c0[b]) { nw += c1[b][0]; per.push({ b: +b, d: c1[b][0] }); } });
    Object.keys(c0).forEach(b => { const a0 = c0[b][0] * B.r, n0 = c0[b][1] * B.r; if (!c1[b]) { ls -= a0; per.push({ b: +b, d: -a0 }); return; }
      const a1 = c1[b][0], n1 = c1[b][1], p0 = a0 / n0, p1 = a1 / n1; oe += (n1 - n0) * p0; se += n1 * (p1 - p0); per.push({ b: +b, d: a1 - a0 }); });
    const v0 = B.v, v1 = D.mon[F], dd = v1 - v0, parts = [['새로 온 거래처', nw, '이번에 처음이거나 다시 온 곳'], ['안 온 거래처', ls, isPart(F) ? '아직 주문이 없는 곳' : '그 달엔 주문이 없던 곳'], ['주문 횟수', oe, '같은 거래처가 더 자주 / 덜 주문'], ['한 번 주문 금액', se, '한 번에 더 많이 / 적게']];
    const mx = Math.max(...parts.map(p => Math.abs(p[1])), 1);
    const rows = parts.map(([t, v, h]) => `<div class="ax-wr"><span class="t">${t}<small>${h}</small></span><span class="br"><i class="${v >= 0 ? 'p' : 'm'}" style="width:${(Math.abs(v) / mx * 50).toFixed(1)}%"></i></span><b class="${v >= 0 ? 'up' : 'dn'}">${sg(v)}</b></div>`).join('');
    const top = per.sort((x, y) => Math.abs(y.d) - Math.abs(x.d)).slice(0, 4).map(x => `<span class="ax-chip ${x.d >= 0 ? 'up' : 'dn'}">${esc(D.biz[x.b])} ${sg(x.d)}</span>`).join('');
    return card(4, '매출이 왜 바뀌었나요', `${ymL(B.k)} → ${ymL(F)}${B.part ? ` · 둘 다 ${CUT()}일까지(≈)` : ''}`, seg + `<p class="ax-big sm">${man(v0)} → ${man(v1)}원 <span class="${dd >= 0 ? 'up' : 'dn'}">${sg(dd)}</span></p><div class="ax-wf">${rows}</div><p class="ax-mu sm">네 줄을 더하면 ${sg(nw + ls + oe + se)}원 = 바뀐 만큼이에요</p><h4 class="ax-h4">가장 많이 바뀐 거래처</h4><div class="ax-chips">${top}</div>`);
  }

  function conc(M) {   // ⑤ 거래처 몰림
    const D = S.d, by = {}; M.forEach(k => Object.entries(D.bm[k] || {}).forEach(([b, x]) => { by[b] = (by[b] || 0) + x[0]; }));
    const L = Object.entries(by).map(([b, v]) => ({ b: +b, v })).sort((x, y) => y.v - x.v), T = L.reduce((s, x) => s + x.v, 0) || 1;
    const t5 = L.slice(0, 5), s5 = t5.reduce((s, x) => s + x.v, 0) / T * 100, s1 = L.length ? L[0].v / T * 100 : 0, s3 = L.slice(0, 3).reduce((s, x) => s + x.v, 0) / T * 100;
    const C = ['#2F6FA8', '#4E8DC6', '#7FB0DD', '#A9CBEA', '#CFE1F2'];
    let acc = 0; const bar = t5.map((x, i) => `<i style="width:${(x.v / T * 100).toFixed(2)}%;background:${C[i]}" title="${esc(D.biz[x.b])} ${(x.v / T * 100).toFixed(1)}%"></i>`).join('') + `<i style="flex:1;background:#E3E9EF" title="나머지"></i>`;
    const warn = s1 >= 40 || s3 >= 60;
    const list = t5.map((x, i) => { acc += x.v / T * 100; return `<li><i style="background:${C[i]}"></i><span>${esc(D.biz[x.b])}</span><b>${(x.v / T * 100).toFixed(1)}%</b><em>${man(x.v)} · 누적 ${acc.toFixed(0)}%</em></li>`; }).join('');
    return card(5, '거래처 몇 곳에 몰렸나요', `${ymL(M[0])} ~ ${ymL(M[M.length - 1])}`, `<p class="ax-big sm">상위 5곳이 <b>${s5.toFixed(0)}%</b><small>전체 ${L.length}곳</small></p>
<div class="ax-stk" role="img" aria-label="상위 5곳 몫 ${s5.toFixed(0)}%">${bar}</div><ol class="ax-ol">${list}</ol><p class="ax-mu sm">나머지 ${Math.max(0, L.length - 5)}곳이 ${(100 - s5).toFixed(0)}%</p>
${warn ? `<p class="ax-warn">⚠ 한두 곳에 많이 몰려 있어요 (1등 ${s1.toFixed(0)}% · 3곳 ${s3.toFixed(0)}%). 그 거래처가 줄이면 매출이 크게 흔들려요.</p>` : '<p class="ax-ok">여러 거래처에 고르게 나뉘어 있어요 👍</p>'}`);
  }

  function bars(M, F, val, opt) {   // 달마다 막대 (HTML) · 누르면 그 달을 자세히
    const step = M.length > 16 ? 3 : M.length > 8 ? 2 : 1;
    return `<div class="ax-bars${opt && opt.neg ? ' neg' : ''}" style="--n:${M.length}">${M.map((k, i) => `<button type="button" data-ax="fm" data-k="${k}" class="${k === F ? 'on' : ''}" aria-pressed="${k === F}" title="${esc(opt.tip(k))}" aria-label="${esc(opt.tip(k))}">${val(k)}<span class="lb">${i % step === 0 || k === F ? (k.slice(5) === '01' || i === 0 ? `${k.slice(2, 4)}.` : '') + +k.slice(5) : ''}</span></button>`).join('')}</div>`;
  }

  function flow(F, M) {   // ⑥ 새 · 다시 온 · 계속 · 끊긴 거래처
    const D = S.d, fl = D._fl; let up = 0, dn = 0;
    M.forEach(k => { const f = fl[k]; up = Math.max(up, f.k + f.r + f.n + f.s); dn = Math.max(dn, f.l); });
    const H = up + dn || 1, zero = up / H * 100;
    const seg = (v, c, t) => v ? `<i style="height:${(v / (t || 1) * 100).toFixed(2)}%;background:${c}"></i>` : '';
    const html = bars(M, F, k => { const f = fl[k]; return `<span class="st" style="height:${zero.toFixed(2)}%">${seg(f.s, FC.s, up)}${seg(f.k, FC.k, up)}${seg(f.r, FC.r, up)}${seg(f.n, FC.n, up)}</span><span class="st dn" style="height:${(100 - zero).toFixed(2)}%">${seg(f.l, FC.l, dn)}</span>`; },
      { neg: 1, tip: k => { const f = fl[k]; return `${ymL(k)} · 계속 ${man(f.k)} · 다시 온 ${man(f.r)} · 새 ${man(f.n)} · 끊긴 ${man(-f.l)}`; } });
    const f = fl[F], part = isPart(F), nm = a => a.length ? a.map(b => esc(D.biz[b])).join(' · ') : '없어요';
    const leg = `<p class="ax-leg"><span><i style="background:${FC.k}"></i>계속 오는 곳</span><span><i style="background:${FC.r}"></i>다시 온 곳</span><span><i style="background:${FC.n}"></i>새 거래처</span><span><i style="background:${FC.l}"></i>${part ? '아직 안 온 곳 (지난달 매출)' : '끊긴 곳 (지난달 매출)'}</span>${fl[M[0]].s ? `<span><i style="background:${FC.s}"></i>자료 첫 달</span>` : ''}</p>`;
    const det = f.s ? '<p class="ax-mu">자료가 시작된 달이라 나누지 않았어요</p>' : !f.nn.length && !f.rn.length && !f.ln.length ? `<p class="ax-ok">${f.k ? Object.keys(D.bm[F] || {}).length + '곳 모두 지난달에도 온 곳이에요 · 새로 온 곳도, ' + (part ? '아직 안 온' : '끊긴') + ' 곳도 없어요 👍' : '이 달엔 주문이 없어요'}</p>` : `<div class="ax-fd"><div><b style="color:${FC.n}">새 ${f.nn.length}곳 · ${man(f.n)}원</b><span>${nm(f.nn)}</span></div><div><b style="color:${FC.r}">다시 온 ${f.rn.length}곳 · ${man(f.r)}원</b><span>${nm(f.rn)}</span></div><div><b style="color:${FC.l}">${part ? '아직 안 온' : '끊긴'} ${f.ln.length}곳 · 지난달 ${man(f.l)}원</b><span>${nm(f.ln)}</span></div></div>`;
    return card(6, '새 · 다시 온 · 끊긴 거래처', '달마다 매출이 어디서 생기고 어디서 빠졌는지 · 막대를 누르면 그 달', leg + html + `<h4 class="ax-h4">${ymL(F)}</h4>` + det, 'wide');
  }

  function cash(F, M) {   // ⑦ 매출 vs 입금
    const D = S.d; let mx = 0, bx = 0; M.forEach(k => { mx = Math.max(mx, D.mon[k], D.pay[k] || 0); bx = Math.max(bx, D._bal[k]); });
    let bn = Infinity; M.forEach(k => { bn = Math.min(bn, D._bal[k]); }); const lo = bn * 0.9, span = (bx - lo) || 1;
    const html = bars(M, F, k => `<span class="pr"><i style="height:${(D.mon[k] / mx * 100).toFixed(1)}%;background:#7FB0DD"></i><i style="height:${((D.pay[k] || 0) / mx * 100).toFixed(1)}%;background:#4F9A6A"></i></span>`,
      { tip: k => `${ymL(k)} · 매출 ${man(D.mon[k])} · 입금 ${man(D.pay[k] || 0)} · 달 끝 미수 ${man(D._bal[k])}` });
    const pts = M.map((k, i) => `${((i + .5) / M.length * 100).toFixed(2)},${(100 - (D._bal[k] - lo) / span * 92).toFixed(2)}`).join(' ');
    const ov = `<svg class="ax-ov" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" stroke="#B8461F" stroke-width="2.4"/></svg>`;
    const pv = ymK(ymI(F) - 1), dB = D._bal[pv] != null ? D._bal[F] - D._bal[pv] : null, low = M.filter(k => (D.pay[k] || 0) < D.mon[k] * 0.8 && !isPart(k));
    return card(7, '매출 vs 들어온 돈', '파란 막대 = 매출 · 초록 막대 = 입금 · 주황 선 = 달 끝 미수', `<p class="ax-leg"><span><i style="background:#7FB0DD"></i>매출</span><span><i style="background:#4F9A6A"></i>입금</span><span><i style="background:#B8461F;height:3px"></i>미수 잔액</span></p>
<div class="ax-ovw">${html}${ov}</div><p class="ax-mu"><b>${ymL(F)}</b> 매출 ${man(D.mon[F])} · 입금 ${man(D.pay[F] || 0)} · 달 끝 미수 <b>${man(D._bal[F])}원</b>${dB != null ? ` <span class="ax-tag ${dB > 0 ? 'dn' : 'up'}">지난달보다 ${sg(dB)}</span>` : ''}</p>
${low.length ? `<p class="ax-warn">⚠ 매출보다 입금이 20% 넘게 적었던 달: ${low.map(ymL).join(' · ')}</p>` : '<p class="ax-ok">판 만큼 잘 들어오고 있어요 👍</p>'}`);
  }

  function mix(F, M) {   // ⑧ 품목 묶음 비중
    const D = S.d, G = D.groups;
    const html = bars(M, F, k => { const v = D.gm[k], t = v.reduce((s, x) => s + x, 0) || 1; return `<span class="st full">${v.map((x, g) => `<i style="height:${(x / t * 100).toFixed(2)}%;background:${GC[g]}"></i>`).join('')}</span>`; },
      { tip: k => { const v = D.gm[k], t = v.reduce((s, x) => s + x, 0) || 1; return `${ymL(k)} · ` + G.map((n, g) => `${n} ${(v[g] / t * 100).toFixed(0)}%`).join(' · '); } });
    const v = D.gm[F], t = v.reduce((s, x) => s + x, 0) || 1, LY = ymK(ymI(F) - 12), ly = D.gm[LY], tl = ly ? ly.reduce((s, x) => s + x, 0) : 0;
    const det = G.map((n, g) => { const p = v[g] / t * 100, q = ly ? ly[g] / tl * 100 : null, d = q == null ? null : Math.round((p - q) * 10) / 10;
      return `<li><i style="background:${GC[g]}"></i><span>${n}</span><b>${p.toFixed(0)}%</b><em>${man(v[g])}원${d == null ? '' : ` · 작년보다 <span class="${d >= 0 ? 'up' : 'dn'}">${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d)}%p</span>`}</em></li>`; }).join('');
    return card(8, '품목 묶음 비중', '달마다 100%로 · 막대를 누르면 그 달', `<p class="ax-leg">${G.map((n, g) => `<span><i style="background:${GC[g]}"></i>${n}</span>`).join('')}</p>${html}<h4 class="ax-h4">${ymL(F)}</h4><ol class="ax-ol">${det}</ol><p class="ax-mu sm">식용꽃 = 혼합식용화 · 비올라 · 팬지 · 미니장미 · 보리지 · 패랭이 / 허브 = 로즈마리 · 민트 · 타임 · 세이지 · 차빌 / 특수잎 = 자스민잎 · 나스터튬잎 · 적쏘렐</p>`);
  }

  function weeks(M) {   // ⑨ 주마다 작년 같은 주 · 성수기
    const D = S.d, a = M[0] + '-01', last = M[M.length - 1], b = last === LAST() ? D.to : last + '-' + mEnd(last);
    const mon = s => { const d = dp(s); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d; };
    const wsum = d0 => { let s = 0, n = 0; for (let i = 0; i < 7; i++) { const x = D._dk[ds(new Date(d0.getTime() + i * DAY))]; if (x) { s += x.v; n++; } } return n ? s : null; };
    const W = []; for (let d = mon(a); ds(d) <= b; d = new Date(d.getTime() + 7 * DAY)) { const v = wsum(d), ly = wsum(new Date(d.getTime() - 364 * DAY)); W.push({ k: ds(d), v, ly, part: ds(new Date(d.getTime() + 6 * DAY)) > D.to }); }
    // 작년(2025) 주마다 → 성수기 = 한 해 주 평균의 1.2배 넘는 주
    const Y = []; for (let d = mon('2025-01-06'); ds(d) <= '2025-12-28'; d = new Date(d.getTime() + 7 * DAY)) Y.push({ d, v: wsum(d) || 0 });
    const ya = Y.reduce((s, x) => s + x.v, 0) / Y.length, peak = Y.filter(x => x.v >= ya * 1.2);
    const pS = peak.length ? peak[0].d : null, pE = peak.length ? peak[peak.length - 1].d : null;
    const inPeak = k => { if (!pS) return false; const d = dp(k), md = (d.getMonth() + 1) * 100 + d.getDate(), s = (pS.getMonth() + 1) * 100 + pS.getDate(), e = (pE.getMonth() + 1) * 100 + pE.getDate() + 6; return md >= s && md <= e; };
    const vals = W.flatMap(x => [x.v || 0, x.ly || 0]), mx = Math.max(...vals, 1) * 1.08, n = W.length;
    const X = i => n > 1 ? (i / (n - 1) * 100).toFixed(2) : '50', Yv = v => (100 - v / mx * 100).toFixed(2);
    const line = (key, st) => { const seg = []; let cur = []; W.forEach((w, i) => { const v = w[key]; if (v == null || (key === 'v' && w.part)) { if (cur.length) seg.push(cur); cur = []; } else cur.push(`${X(i)},${Yv(v)}`); }); if (cur.length) seg.push(cur); return seg.map(s => `<polyline points="${s.join(' ')}" ${st}/>`).join(''); };
    const band = W.map((w, i) => inPeak(w.k) ? `<rect x="${(Math.max(0, i - .5) / Math.max(1, n - 1) * 100).toFixed(2)}" width="${(100 / Math.max(1, n - 1)).toFixed(2)}" y="0" height="100" fill="#FFF1DD"/>` : '').join('');
    const svg = `<svg class="ax-ln" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${band}${[25, 50, 75].map(y => `<line x1="0" x2="100" y1="${y}" y2="${y}" class="gd"/>`).join('')}${line('ly', 'stroke="#9AA7B5" stroke-dasharray="3 2"')}${line('v', 'stroke="#2F6FA8" stroke-width="2.6"')}</svg>`;
    const both = W.filter(w => w.v != null && w.ly != null && !w.part), sv = both.reduce((s, w) => s + w.v, 0), sl = both.reduce((s, w) => s + w.ly, 0);
    const fmd = d => (d.getMonth() + 1) + '/' + d.getDate(), fyd = d => String(d.getFullYear()).slice(2) + '.' + (d.getMonth() + 1) + '.' + d.getDate();
    const today = dp(D.to), nxt = pS ? new Date(today.getFullYear() + ((today.getMonth() + 1) * 100 + today.getDate() > (pS.getMonth() + 1) * 100 + pS.getDate() ? 1 : 0), pS.getMonth(), pS.getDate()) : null;
    const wk = nxt ? Math.ceil((nxt - today) / DAY / 7) : null;
    const xl = n ? `<div class="ax-xl"><span>${fyd(dp(W[0].k))}</span>${n > 2 ? `<span>${fyd(dp(W[n >> 1].k))}</span>` : ''}<span>${fyd(dp(W[n - 1].k))}</span></div>` : '';
    return card(9, '주마다 · 작년 같은 주와 비교', `${n}주 · 주황 바탕 = 작년 성수기`, `<p class="ax-mu">${both.length ? `작년 같은 주보다 <b class="${sv >= sl ? 'up' : 'dn'}">${pf(pct(sv, sl))}</b> (${both.length}주 합계 ${man(sv)} / 작년 ${man(sl)})` : '작년 같은 주 자료가 없어요 (2024년 자료 없음)'}</p>
<div class="ax-lw"><div class="ax-yl"><span style="top:${(100 - 100 / 1.08).toFixed(1)}%">${man(mx / 1.08)}</span><span style="top:${(100 - 50 / 1.08).toFixed(1)}%">${man(mx / 2.16)}</span></div>${svg}${xl}</div>
<p class="ax-leg"><span><i style="background:#2F6FA8"></i>고른 기간</span><span><i class="ds" style="border-color:#9AA7B5"></i>작년 같은 주</span><span><i style="background:#FFE3C2"></i>성수기</span></p>
${pS ? `<p class="ax-mu">작년 성수기는 <b>${fmd(pS)} ~ ${fmd(new Date(pE.getTime() + 6 * DAY))}</b> (주 평균의 1.2배 넘던 주)${wk != null ? ` · 다음 성수기까지 약 <b>${wk}주</b> 남았어요 → 그 전에 물량 · 일손을 챙겨요` : ''}</p>` : ''}`);
  }

  const rangeM = () => range().M;
  // ---------- 한 칸 + 왼쪽 탭 (허브아이 정리 › 결과 · 내려받기처럼 · 사용자 요청 2026-12-16 '허브아이처럼 묶기') ----------
  const RI = {
    trend: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m3 17 6-6 4 4 8-8M15 7h6v6"/></svg>',
    users: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20c-.4-2-1.5-3.6-3-4.5"/></svg>',
    coin: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M14.5 9.2c-.6-.8-1.5-1.2-2.6-1.2-1.6 0-2.7.8-2.7 2s1.1 1.7 2.8 2 2.8.9 2.8 2.1-1.2 2-2.8 2c-1.2 0-2.2-.5-2.8-1.3M12 6.5V8M12 16v1.5"/></svg>',
    cal: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
    truck: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 6.5h11v10h-11zM13.5 10h4l3 3v3.5h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/></svg>',
    pie: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5v8.5h8.5A8.5 8.5 0 1 1 12 3.5z"/><path d="M15 3.8A8.5 8.5 0 0 1 20.2 9H15z"/></svg>',
    swap: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5"/></svg>',
    alert: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.2v.3"/></svg>',
    box: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m3.5 7.5 8.5-4 8.5 4v9l-8.5 4-8.5-4z"/><path d="m3.5 7.5 8.5 4 8.5-4M12 11.5v9"/></svg>',
    target: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/></svg>',
    wallet: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18M16 14.5h2"/></svg>',
    link: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 7H6.5a5 5 0 0 0 0 10H9M15 7h2.5a5 5 0 0 1 0 10H15M8 12h8"/></svg>',
    chart: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>'
  };
  const RK = id => 'erp_rx_' + id, rxGet = id => { try { return localStorage.getItem(RK(id)) || ''; } catch (e) { return ''; } };
  function rail(id, title, L) {   // L: [[키, 이름, 아이콘, 꼬리표, () => 안 내용, 꼬리표 색]]
    let k = rxGet(id); if (!L.some(x => x[0] === k)) k = L[0][0];
    const cur = L.find(x => x[0] === k);
    return `<div class="ax-rxw"><section class="ax-rx" aria-label="${title}"><div class="ax-rail" role="tablist" aria-label="${title}">${L.map(x => `<button type="button" role="tab" data-ax="rx" data-g="${id}" data-k="${x[0]}" aria-selected="${x[0] === k}" class="${x[0] === k ? 'on' : ''}">${RI[x[2]] || ''}<b>${x[1]}</b>${x[3] != null && x[3] !== '' ? `<em class="${x[5] || ''}">${x[3]}</em>` : ''}</button>`).join('')}</div><div class="ax-rp" role="tabpanel">${cur[4]()}</div></section></div>`;
  }
  const two = (...h) => `<div class="ax-two">${h.join('')}</div>`;
  function render() {
    if (!S.d) { root.innerHTML = `<div class="ax-hd"><h2>한눈에 보기</h2></div><p class="ax-mu" style="margin-top:8px">${S.err ? '자료를 불러오지 못했어요: ' + esc(S.err) + ' <button type="button" class="ax-btn" data-ax="re">다시 해 보기</button>' : '자료를 불러오는 중…'}</p>`; return; }
    const R = range(), M = R.M;
    if (!M.length) { root.innerHTML = `<div class="ax-hd"><h2>한눈에 보기</h2></div><p class="ax-mu" style="margin-top:8px">고른 달(${ymL(R.a)} ~ ${ymL(R.b)})엔 자료가 없어요. 자료는 ${ymL(S.d._m[0])} ~ ${ymL(LAST())}에 있어요. 위 달력에서 다시 골라 주세요.</p>`; return; }
    if (!S.fm || !M.includes(S.fm)) S.fm = M[M.length - 1];
    const F = S.fm, i = M.indexOf(F);
    const head = `<div class="ax-hd"><h2>한눈에 보기</h2><span class="ax-sub">${ymL(M[0])} ~ ${ymL(M[M.length - 1])} · 위 달력 기간</span>${S.d.sample ? '<span class="ax-smp" title="진짜 판매 · 입금 기록을 받으면 바뀌어요">예시 자료 · 진짜 기록이 오면 바뀌어요</span>' : ''}
<div class="ax-tools"><button type="button" class="ax-btn" data-ax="xl" title="고른 기간 달마다 숫자를 엑셀(CSV)로 받아요">${IC.x}<span>엑셀</span></button><button type="button" class="ax-btn" data-ax="img" title="요약 · 달마다 표를 그림으로 복사해요">${IC.i}<span>이미지</span></button>${num(10)}</div></div>
<div class="ax-fm" role="group" aria-label="자세히 볼 달"><span>자세히 볼 달</span><button type="button" class="ax-arr" data-ax="fmv" data-d="-1" aria-label="앞 달" ${i ? '' : 'disabled'}>‹</button><b>${ymL(F)}${isPart(F) ? ` <small>${CUT()}일까지</small>` : ''}</b><button type="button" class="ax-arr" data-ax="fmv" data-d="1" aria-label="다음 달" ${i < M.length - 1 ? '' : 'disabled'}>›</button><span class="ax-mu sm">아래 막대 · 달 이름을 눌러도 바뀌어요</span></div>
<p class="ax-msg" role="status">${esc(S.msg)}</p>`;
    const keep = (() => { const a = document.activeElement; return a && root.contains(a) && a.dataset && a.dataset.ax ? [a.dataset.ax, a.dataset.k || '', a.dataset.d || ''] : null; })();
    root.innerHTML = head + tiles(F, M) + rail('ana', '매출 한눈에 보기', [
      ['mo', '이번 달 · 목표', 'target', '', () => two(cum(F), goal(F))],
      ['why', '왜 바뀌었나', 'trend', '', () => why(F)],
      ['flow', '거래처 변화', 'users', '', () => flow(F, M)],
      ['mix', '매출 구성', 'pie', '', () => two(conc(M), mix(F, M))],
      ['cash', '매출 vs 입금', 'wallet', '', () => cash(F, M)],
      ['when', '언제 잘 팔리나', 'cal', '', () => heat(F, M)],
      ['wk', '주마다 작년과', 'chart', '', () => weeks(M)]]);
    if (keep) { const f = root.querySelector(`[data-ax="${keep[0]}"]` + (keep[1] ? `[data-k="${keep[1]}"]` : '') + (keep[2] ? `[data-d="${keep[2]}"]` : '')); if (f && !f.disabled) f.focus({ preventScroll: true }); }
  }

  // ---------- 엑셀 · 이미지 ----------
  function monthRows(M) {
    const D = S.d; return M.map(k => { const ly = D.mon[ymK(ymI(k) - 12)], pv = D.mon[ymK(ymI(k) - 1)], c = D.bm[k] || {}, f = D._fl[k], g = D.gm[k], gt = g.reduce((s, x) => s + x, 0) || 1, gg = goalOf(k);
      const tv = Object.values(c).map(x => x[0]).sort((x, y) => y - x), t5 = tv.slice(0, 5).reduce((s, x) => s + x, 0);
      return { k, v: D.mon[k], ly, pLy: ly ? pct(D.mon[k], ly) : null, pPv: pv ? pct(D.mon[k], pv) : null, no: Object.values(c).reduce((s, x) => s + x[1], 0), nb: tv.length,
        nn: f.s ? '' : f.nn.length, rn: f.s ? '' : f.rn.length, ln: f.s ? '' : f.ln.length, pay: D.pay[k] || 0, bal: D._bal[k], g: g.map(x => Math.round(x / gt * 1000) / 10), t5: Math.round(t5 / (D.mon[k] || 1) * 1000) / 10, goal: gg ? gg.v : '', gp: gg ? Math.round(D.mon[k] / gg.v * 1000) / 10 : '' }; });
  }
  function csv() {
    const M = rangeM(), G = S.d.groups, rows = [['달', '매출(원)', '작년 같은 달(원)', '작년보다(%)', '지난달보다(%)', '주문 횟수', '거래처 수', '새 거래처', '다시 온 곳', '끊긴 곳', '입금(원)', '달 끝 미수(원)', ...G.map(n => n + '(%)'), '상위 5곳 몫(%)', '목표(원)', '목표 달성(%)']];
    monthRows(M).forEach(r => rows.push([r.k + (isPart(r.k) ? ' (' + CUT() + '일까지)' : ''), r.v, r.ly || '', r.pLy == null ? '' : r.pLy, r.pPv == null ? '' : r.pPv, r.no, r.nb, r.nn, r.rn, r.ln, r.pay, r.bal, ...r.g, r.t5, r.goal, r.gp]));
    const txt = '﻿' + rows.map(r => r.map(c => /[",\n]/.test(String(c)) ? '"' + String(c).replace(/"/g, '""') + '"' : c).join(',')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' }));
    a.download = `허브다섯메_매출분석_${M[0]}~${M[M.length - 1]}.csv`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    say('엑셀 파일을 내려받았어요 (' + (rows.length - 1) + '달)');
  }
  function image() {
    const M = rangeM(), R = monthRows(M).slice(-24), F = S.fm, D = S.d;
    const W = 760, H = 240 + R.length * 30 + 40, cv = document.createElement('canvas'), k = 2; cv.width = W * k; cv.height = H * k;
    const g = cv.getContext('2d'); g.scale(k, k); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    const F_ = (w, s) => `${w} ${s || 15}px "IBM Plex Sans KR","Noto Sans KR","Apple SD Gothic Neo",sans-serif`;
    g.fillStyle = '#1C2633'; g.font = F_(800, 26); g.fillText('매출 한눈에 보기', 28, 48);
    g.font = F_(500); g.fillStyle = '#4B5768'; g.fillText(`${ymL(M[0])} ~ ${ymL(M[M.length - 1])}${D.sample ? ' · 예시 자료' : ''}`, 28, 76);
    const by = base(F, 'y'), bm = base(F, 'm'), part = isPart(F);
    const T = [[ymL(F) + ' 매출', man(D.mon[F]) + '원'], ['지난달보다', bm ? pf(pct(D.mon[F], bm.v)) : '—'], ['작년 같은 달보다', by ? pf(pct(D.mon[F], by.v)) : '—'], part ? ['이달 끝 예상', man(fc(F).est) + '원'] : ['기간 합계', man(M.reduce((s, x) => s + D.mon[x], 0)) + '원']];
    T.forEach((t, i) => { const x = 28 + i * 178; g.fillStyle = i === 3 ? '#EAF3FC' : '#F5F8FB'; g.fillRect(x, 96, 168, 84); g.fillStyle = '#4B5768'; g.font = F_(600, 13); g.fillText(t[0], x + 14, 120); g.fillStyle = '#1C2633'; g.font = F_(800, 22); g.fillText(t[1], x + 14, 160); });
    let y = 216; g.font = F_(700, 13); g.fillStyle = '#4B5768'; [['달', 28], ['매출', 250], ['작년 같은 달', 400], ['작년보다', 540], ['달 끝 미수', 732]].forEach(([t, x], i) => { if (i) g.fillText(t, x - g.measureText(t).width, y); else g.fillText(t, x, y); });
    y += 26; R.forEach(r => { g.font = F_(r.k === F ? 800 : 600, 14); g.fillStyle = '#1C2633'; g.fillText(ymL(r.k) + (isPart(r.k) ? ` (${CUT()}일까지)` : ''), 28, y);
      const rt = (t, x, c) => { g.fillStyle = c || '#1C2633'; g.fillText(t, x - g.measureText(t).width, y); };
      rt(man(r.v), 250); rt(r.ly ? man(r.ly) : '—', 400, '#4B5768'); rt(pf(r.pLy), 540, r.pLy == null ? '#4B5768' : r.pLy >= 0 ? '#1F6B3F' : '#A12F25'); rt(man(r.bal), 732, '#8A3110');
      g.strokeStyle = '#EEF3F8'; g.beginPath(); g.moveTo(28, y + 10); g.lineTo(W - 28, y + 10); g.stroke(); y += 30; });
    g.font = F_(500, 12); g.fillStyle = '#8693A3'; g.fillText('허브다섯메 ERP · 매출분석 · 단위 원 (만 · 억)', 28, H - 16);
    cv.toBlob(async b => { try { if (navigator.clipboard && window.ClipboardItem) { await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]); say('그림을 복사했어요 · 카톡 창에 붙여 넣으면 돼요'); return; } } catch (e) {}
      const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `매출분석_${M[0]}~${M[M.length - 1]}.png`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); say('그림 파일을 내려받았어요'); }, 'image/png');
  }
  let mt = 0; const say = m => { S.msg = m; const e = root.querySelector('.ax-msg'); if (e) e.textContent = m; clearTimeout(mt); mt = setTimeout(() => { S.msg = ''; const e2 = root.querySelector('.ax-msg'); if (e2) e2.textContent = ''; }, 4000); };

  // ---------- 누르기 ----------
  function gSave() {
    const inp = root.querySelector('[data-ax="gin"]'), v = Math.round(parseFloat(String(inp && inp.value || '').replace(/[^\d.]/g, '')) * 1e4);
    if (!(v > 0)) { say('목표를 만 원 단위 숫자로 적어 주세요 (예: 6500)'); if (inp) inp.focus(); return; }
    const g = goals(); g[S.fm] = v; try { localStorage.setItem(GK, JSON.stringify(g)); } catch (e) {}
    S.gEdit = false; render(); say(`${ymL(S.fm)} 목표를 ${man(v)}원으로 정했어요 (이 기기에만 저장돼요)`);
  }
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-ax]'); if (!b || b.tagName === 'INPUT') return; const k = b.dataset.ax;
    if (k === 'rx') { try { localStorage.setItem(RK(b.dataset.g), b.dataset.k); } catch (x) {} render(); const r = root.querySelector('.ax-rx'); if (r && r.getBoundingClientRect().top < 0) r.scrollIntoView({ block: 'start' }); const f = root.querySelector(`[data-ax="rx"][data-k="${b.dataset.k}"]`); if (f) f.focus({ preventScroll: true }); return; }
    if (k === 'fm') { S.fm = b.dataset.k; S.day = null; render(); }
    else if (k === 'fmv') { const M = rangeM(), i = M.indexOf(S.fm) + +b.dataset.d; if (M[i]) { S.fm = M[i]; S.day = null; render(); } }
    else if (k === 'cmp') { S.cmp = b.dataset.k; render(); }
    else if (k === 'day') { S.day = S.day === b.dataset.k ? null : b.dataset.k; render(); }
    else if (k === 'ged') { S.gEdit = !S.gEdit; render(); if (S.gEdit) { const i = root.querySelector('[data-ax="gin"]'); if (i) { i.focus(); i.select(); } } }
    else if (k === 'gx') { S.gEdit = false; render(); }
    else if (k === 'gsv') gSave();
    else if (k === 'gdf') { const g = goals(); delete g[S.fm]; try { localStorage.setItem(GK, JSON.stringify(g)); } catch (x) {} S.gEdit = false; render(); say('목표를 작년 같은 달 매출로 돌렸어요'); }
    else if (k === 'xl') csv();
    else if (k === 'img') image();
    else if (k === 're') load();
  });
  root.addEventListener('keydown', e => {
    if (e.target.dataset && e.target.dataset.ax === 'gin') { if (e.key === 'Enter') { e.preventDefault(); gSave(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); S.gEdit = false; render(); } }
  });

  // ---------- 모양 ----------
  const st = document.createElement('style'); st.textContent = `
.ax-rxw{container-type:inline-size;min-width:0}
.ax-rx{display:grid;grid-template-columns:fit-content(300px) minmax(0,1fr);gap:0;border:1px solid #DCE6F1;border-radius:18px;background:#fff;min-width:0}
.ax-rail{display:grid;gap:4px;align-content:start;padding:12px 10px;position:sticky;top:12px;align-self:start}
.ax-rail button{font:inherit;font-size:14.5px;text-align:left;border:0;border-radius:12px;background:none;color:#1C2633;min-height:44px;padding:6px 10px 6px 12px;display:flex;align-items:center;gap:9px;cursor:pointer;line-height:1.3}
.ax-rail button svg{width:19px;height:19px;flex:none;color:#8693A3}
.ax-rail button b{font-weight:600;flex:1;min-width:0;white-space:nowrap}
.ax-rail button em{font-style:normal;flex:none;font-size:12px;font-weight:800;background:#EEF3F8;color:#4B5768;border-radius:99px;padding:1px 8px;white-space:nowrap}
.ax-rail button em.w{background:#FFF1E6;color:#8A3110}
.ax-rail button:hover:not(.on){background:#F5F8FB}
.ax-rail button.on{background:#EAF3FC;color:#2F6FA8}.ax-rail button.on b{font-weight:800}.ax-rail button.on svg{color:#2F6FA8}
.ax-rail button:focus-visible{outline:2px solid #2F6FA8;outline-offset:1px}
.ax-rp{min-width:0;padding:16px 18px 18px;container-type:inline-size;border-left:1px solid #E3EAF2}
.ax-rp .ax-card{border:0;border-radius:0;padding:0;background:none;box-shadow:none}
.ax-two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px 0}.ax-two>*{min-width:0}.ax-two>*+*{border-left:1px solid #E3EAF2;padding-left:20px;margin-left:20px}
.ax-two:has(>.wide){grid-template-columns:minmax(0,1fr)}.ax-two:has(>.wide)>*+*{border-left:0;padding-left:0;margin-left:0;border-top:1px solid #E3EAF2;padding-top:16px}
@container (max-width:640px){.ax-two{grid-template-columns:minmax(0,1fr)}.ax-two>*+*{border-left:0;padding-left:0;margin-left:0;border-top:1px solid #E3EAF2;padding-top:16px}}
@container (max-width:700px){.ax-rx{grid-template-columns:minmax(0,1fr)}.ax-rail{position:static;display:flex;flex-wrap:wrap;gap:6px;padding:12px 12px 10px;border-right:0;border-bottom:1px solid #E3EAF2}.ax-rail::-webkit-scrollbar{display:none}.ax-rail button{flex:none;min-height:40px;border:1px solid #C6D6E6;border-radius:99px;padding:0 12px;font-size:14px;white-space:nowrap}.ax-rail button.on{border-color:#2F6FA8}.ax-rail button b{flex:none}.ax-rp{padding:14px 12px 16px;border-left:0}}

#erp-ax{container-type:inline-size}
.ax{background:#fff;border-radius:22px;border:1px solid #DCE6F1;padding:20px 22px 22px;color:#1C2633;font:inherit;line-height:1.45;box-sizing:border-box;display:flex;flex-direction:column;gap:16px}
.ax *{box-sizing:border-box}.ax button{font:inherit;cursor:pointer;color:inherit}
.ax-hd{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px}.ax-hd h2{margin:0;font-size:22px;font-weight:700}
.ax-sub{font-size:13px;color:#4B5768}
.ax-smp{font-size:12px;font-weight:700;color:#8A3110;background:#FFF1E6;border:1px solid #F3C7A8;border-radius:99px;padding:3px 10px;white-space:nowrap}
.ax-tools{margin-left:auto;display:flex;gap:8px;align-items:center}
.ax-btn{min-height:40px;padding:0 14px;border-radius:12px;border:1px solid #C6D6E6;background:#fff;font-size:14px;font-weight:600;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.ax-btn svg{width:17px;height:17px;flex:none}.ax-btn.sm{min-height:34px;padding:0 10px;font-size:13px}.ax-btn.pri{background:#2F6FA8;border-color:#2F6FA8;color:#fff}
.ax-n{display:inline-grid;place-items:center;min-width:22px;height:22px;padding:0 5px;border-radius:99px;background:#EAF3FC;color:#2F6FA8;font-size:12px;font-weight:800;flex:none}
.ax-msg{font-size:13px;color:#2E7D4F;font-weight:600;margin:0}.ax-msg:empty{display:none}
.ax-fm{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;background:#F5F8FB;border-radius:14px;padding:8px 12px;font-size:14px}
.ax-fm>b{font-size:16px;white-space:nowrap}.ax-fm small{font-size:12px;color:#4B5768;font-weight:600}
.ax-arr{width:36px;height:36px;border-radius:18px;border:1px solid #C6D6E6;background:#fff;font-size:18px;line-height:1;padding:0;display:grid;place-items:center}
.ax-arr:disabled{opacity:.35;cursor:default}
.ax-tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.ax-tile{background:#F5F8FB;border-radius:18px;padding:14px 16px;display:flex;flex-direction:column;gap:2px;min-width:0}
.ax-tile.hl{background:#EAF3FC}
.ax-tile>span{font-size:13px;color:#4B5768;font-weight:600}.ax-tile b{font-size:24px;font-weight:800;letter-spacing:-.3px;white-space:nowrap}.ax-tile em{font-style:normal;font-size:12px;color:#4B5768}
.up{color:#1F6B3F}.dn{color:#A12F25}
.ax-g2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px}
.ax-card{border:1px solid #DCE6F1;border-radius:18px;padding:14px 16px;min-width:0;display:flex;flex-direction:column;gap:8px}
.ax-card h3{margin:0;font-size:16px;font-weight:800;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ax-card h3 small{font-size:12.5px;font-weight:500;color:#4B5768}
.ax-h4{margin:6px 0 0;font-size:14px;font-weight:800}
.ax-mu{font-size:13.5px;color:#4B5768;margin:0}.ax-mu.sm{font-size:12px}.ax-mu b{color:#1C2633}
.ax-ok{font-size:13.5px;color:#1F6B3F;font-weight:600;margin:0}
.ax-warn{font-size:13.5px;color:#8A3110;background:#FFF1E6;border-radius:12px;padding:8px 12px;margin:0;font-weight:600}
.ax-big{margin:0;font-size:26px;font-weight:800;letter-spacing:-.3px}.ax-big small{font-size:13px;font-weight:600;color:#4B5768;margin-left:6px}.ax-big.sm{font-size:19px}
.ax-tag{font-size:12px;font-weight:700;border-radius:99px;padding:1px 8px;white-space:nowrap}.ax-tag.up{background:#E5F2EA}.ax-tag.dn{background:#FBE9E7}
.ax-leg{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12.5px;color:#4B5768;margin:0}
.ax-leg span{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}.ax-leg i{width:12px;height:12px;border-radius:3px;display:inline-block}.ax-leg i.ds{height:0;border-top:2px dashed;border-radius:0;width:16px}
.ax-lw{position:relative;height:180px;padding-left:44px;padding-bottom:20px}
.ax-ln{width:100%;height:100%;display:block;overflow:visible}.ax-ln polyline,.ax-ln line,.ax-ov polyline{fill:none;vector-effect:non-scaling-stroke;stroke-width:1.6;stroke-linejoin:round;stroke-linecap:round}
.ax-ln polyline{stroke-width:2}.ax-ln .gd{stroke:#EEF3F8;stroke-width:1}
.ax-yl{position:absolute;left:0;top:0;bottom:20px;width:40px}.ax-yl span{position:absolute;right:0;transform:translateY(-50%);font-size:11px;color:#8693A3;white-space:nowrap}
.ax-xl{position:absolute;left:44px;right:0;bottom:0;display:flex;justify-content:space-between;font-size:11px;color:#8693A3}
.ax-gt{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 10px}.ax-gt b{font-size:30px;font-weight:800}.ax-gt span{font-size:14px;color:#4B5768}.ax-gt .ax-btn{margin-left:auto}
.ax-pb{position:relative;height:14px;background:#EEF3F8;border-radius:99px}.ax-pb i{display:block;height:100%;background:linear-gradient(90deg,#4E8DC6,#2F6FA8);border-radius:99px}
.ax-pb s{position:absolute;top:100%;width:0;height:0;border:6px solid transparent;border-bottom-color:#B8461F;transform:translate(-50%,-4px)}
.ax-ged{display:flex;flex-wrap:wrap;gap:8px;align-items:center;background:#F5F8FB;border-radius:12px;padding:8px 10px}.ax-ged[hidden]{display:none}
.ax-ged label{display:flex;align-items:center;gap:6px;font-size:14px;font-weight:600}
.ax-ged input{width:110px;height:40px;border-radius:10px;border:1px solid #C6D6E6;padding:0 10px;font:inherit;font-size:16px;text-align:right}
.ax-gs{display:flex;gap:4px;align-items:flex-end;height:64px;margin-top:4px}
.ax-gm{flex:1;min-width:0;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;border:0;background:none;padding:0;gap:2px;position:relative}
.ax-gm i{display:block;width:70%;max-width:22px;border-radius:4px 4px 2px 2px;min-height:2px}
.ax-gm span{font-size:10.5px;color:#4B5768;line-height:1}.ax-gm.on span{color:#1C2633;font-weight:800}
.ax-gm::before{content:'';position:absolute;left:0;right:0;bottom:12px;height:calc(100% - 12px);background:linear-gradient(#EEF3F8,#EEF3F8) top/100% 1px no-repeat}
.ax-seg{display:inline-flex;background:#EEF3F8;border-radius:12px;padding:3px;gap:2px;align-self:flex-start}
.ax-seg button{border:0;background:transparent;border-radius:9px;min-height:36px;padding:0 12px;font-size:13.5px;font-weight:600;color:#33465C;white-space:nowrap}
.ax-seg button[aria-pressed=true]{background:#fff;color:#1C2633;box-shadow:0 1px 3px rgba(20,40,70,.15)}
.ax-wf{display:flex;flex-direction:column;gap:6px}
.ax-wr{display:grid;grid-template-columns:minmax(0,9.5em) minmax(60px,1fr) auto;gap:8px;align-items:center}
.ax-wr .t{font-size:13.5px;font-weight:700;display:flex;flex-direction:column;line-height:1.25;min-width:0}.ax-wr .t small{font-size:11.5px;font-weight:500;color:#4B5768}
.ax-wr .br{position:relative;height:18px;background:linear-gradient(#C6D6E6,#C6D6E6) center/1px 100% no-repeat}
.ax-wr .br i{position:absolute;top:2px;bottom:2px;border-radius:4px}.ax-wr .br i.p{left:50%;background:#4F9A6A}.ax-wr .br i.m{right:50%;background:#D9645A}
.ax-wr b{font-size:14px;font-variant-numeric:tabular-nums;white-space:nowrap;text-align:right;min-width:4.5em}
.ax-chips{display:flex;flex-wrap:wrap;gap:6px}.ax-chip{font-size:12.5px;font-weight:700;border-radius:99px;padding:3px 10px;background:#F5F8FB;white-space:nowrap}
.ax-stk{display:flex;height:18px;border-radius:99px;overflow:hidden}.ax-stk i{display:block;height:100%}
.ax-ol{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}
.ax-ol li{display:grid;grid-template-columns:12px minmax(0,1fr) auto;gap:2px 8px;align-items:center;font-size:14px}
.ax-ol li>i{width:12px;height:12px;border-radius:3px}.ax-ol li span{font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ax-ol li b{font-variant-numeric:tabular-nums}
.ax-ol li em{grid-column:2/-1;font-style:normal;font-size:12px;color:#4B5768}
.ax-card.wide{grid-column:1/-1}
.ax-bars{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:3px;height:190px;padding-bottom:18px;position:relative}
.ax-bars>button{border:0;background:none;padding:0;height:100%;display:flex;flex-direction:column;justify-content:flex-end;position:relative;border-radius:6px;min-width:0}
.ax-bars>button:hover{background:#F5F8FB}.ax-bars>button.on{background:#EAF3FC;outline:2px solid #9CC2E6}
.ax-bars .lb{position:absolute;left:50%;bottom:-17px;transform:translateX(-50%);font-size:10.5px;color:#4B5768;white-space:nowrap}.ax-bars>button.on .lb{color:#1C2633;font-weight:800}
.ax-bars .st{display:flex;flex-direction:column-reverse;width:72%;max-width:30px;margin:0 auto}.ax-bars .st i{display:block;width:100%}
.ax-bars .st.full{height:100%;border-radius:4px;overflow:hidden}
.ax-bars.neg>button{justify-content:flex-start}.ax-bars.neg .st.dn{flex-direction:column;border-top:1px solid #9AA7B5}
.ax-bars .pr{display:flex;align-items:flex-end;justify-content:center;gap:1px;height:100%;width:100%}.ax-bars .pr i{display:block;width:36%;max-width:13px;border-radius:3px 3px 1px 1px;min-height:1px}
.ax-ovw{position:relative}.ax-ov{position:absolute;left:0;right:0;top:0;height:calc(100% - 18px);width:100%;pointer-events:none;overflow:visible}
.ax-fd{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.ax-fd>div{background:#F5F8FB;border-radius:12px;padding:8px 12px;display:flex;flex-direction:column;gap:2px;font-size:13px;min-width:0}
.ax-fd b{font-size:13.5px}.ax-fd span{color:#4B5768}
.ax-hmw{overflow-x:auto;scrollbar-width:none;max-height:340px;overflow-y:auto}.ax-hmw::-webkit-scrollbar{display:none}
.ax-hm{border-collapse:separate;border-spacing:2px;width:100%;font-size:12.5px;font-variant-numeric:tabular-nums}
.ax-hm th{font-weight:700;color:#4B5768;text-align:center;padding:3px 2px;white-space:nowrap}
.ax-hm thead th{position:sticky;top:0;background:#fff;z-index:1}
.ax-hm tbody th button{border:0;background:none;font-size:12.5px;font-weight:700;padding:4px 6px;border-radius:8px;white-space:nowrap;color:#33465C}
.ax-hm tbody th button[aria-pressed=true]{background:#2F6FA8;color:#fff}.ax-hm .ls{display:none}
.ax-hm td{text-align:center;border-radius:6px;padding:5px 2px;min-width:34px}
.ax-hm tfoot td{font-weight:800;background:#F5F8FB}.ax-hm tfoot td.best{background:#DCEFE3;color:#1E4A2E}.ax-hm tfoot td.low{background:#FBE9E7;color:#A12F25}
.ax-cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:3px}
.ax-cal>b{font-size:11.5px;color:#4B5768;text-align:center}
.ax-cal>span,.ax-cal>button{min-height:42px;border-radius:8px;border:0;padding:3px 0;font-size:12.5px;font-weight:700;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1.15;min-width:0}
.ax-cal small{font-size:10.5px;font-weight:600;opacity:.9}
.ax-cal>span.off{background:#F3F6F9;color:#9AA7B5}.ax-cal>span.fu{border:1px dashed #CAD7E5;color:#9AA7B5}
.ax-cal>button[aria-pressed=true]{outline:3px solid #E08A5E;outline-offset:-1px}
@container (max-width:900px){.ax-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}}
@container (max-width:760px){.ax{padding:14px 12px 16px}.ax-g2{grid-template-columns:minmax(0,1fr)}.ax-fd{grid-template-columns:minmax(0,1fr)}.ax-tools{margin-left:0}.ax-hd h2{font-size:20px}.ax-fm .ax-mu{flex-basis:100%}}
@container (max-width:420px){.ax-tile{padding:12px}.ax-tile b{font-size:19px}.ax-tile em{font-size:11.5px}.ax-card{padding:12px}.ax-bars{height:160px;gap:2px}.ax-wr{grid-template-columns:minmax(0,7.5em) minmax(40px,1fr) auto}.ax-gt b{font-size:24px}.ax-hm td{min-width:0;font-size:11px;padding:5px 1px}.ax-hm .lf{display:none}.ax-hm .ls{display:inline}.ax-hm tbody th button{padding:4px 3px}.ax-big{font-size:22px}}
@container (max-width:340px){.ax-tiles{gap:8px}.ax-tile b{font-size:17px}.ax-btn span{display:none}.ax-btn{padding:0 10px}}

@container (max-width:420px){.ax-gm{padding-bottom:13px}.ax-gm span{position:absolute;bottom:0;left:50%;transform:translateX(-50%);white-space:nowrap}.ax-gm:nth-child(even):not(.on) span{visibility:hidden}.ax-gs{height:76px}}
`;

  // ---------- 자료 · 붙이기 ----------
  async function load() { S.err = ''; render(); try { const r = await fetch(SRC + '?t=' + Date.now(), { cache: 'no-cache' }); if (!r.ok) throw new Error(r.status); S.d = prep(await r.json()); } catch (e) { S.err = String(e && e.message || e); } S.key = ''; tick(); render(); }
  let started = false, q = 0;
  function tick() { q = 0; const sl = document.querySelector(SLOT); if (!sl) return;
    if (root.parentNode !== sl) sl.appendChild(root);
    if (!started) { started = true; load(); return; }
    if (S.d) { const R = range(), key = R.a + '|' + R.b; if (key !== S.key) { if (S.key) S.fm = null; S.key = key; render(); } } }
  const boot = () => { document.head.appendChild(st); new MutationObserver(() => { if (!q) q = requestAnimationFrame(tick); }).observe(document.body, { childList: true, subtree: true, characterData: true }); tick(); setInterval(() => { if (!document.hidden && root.isConnected) tick(); }, 700); };
  if (document.body) boot(); else document.addEventListener('DOMContentLoaded', boot);
})();
