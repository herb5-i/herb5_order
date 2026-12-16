// 허브다섯메 ERP · 출고율 '한눈에 보기' 10가지 (사용자 요청 2026-12-16 '전부')
// - 자료: erp/ship.json {weeks: 주 시작(월), items[{n,u,p,g}], biz[], rows[[주, 품목, 거래처, 발주, 출고]], wd{주: 월~토 [발주 금액, 출고 금액]}, subs[[주, 모자란 품목, 대신 품목, 거래처, 양]]}
//   sample: true면 '예시 자료' 꼬리표 (tools/erp_sample_ship.py가 만든 지어낸 숫자 · 탭 표의 세 주 숫자에 맞춤)
// - 자리: 출고율 탭 달력 아래 #erp-sx[data-keep] (dc.js가 안 건드려요) · 주는 그 달력(state.cb.ship.a 또는 state.wk)을 따라가요
// - 10가지: ①주마다 흐름 ②놓친 돈 ③거래처별 ④요일별 ⑤다음 주 예상 vs 보낼 수 있는 양 ⑥늘 모자람 · 늘 넉넉
//   ⑦품절 안내 글 ⑧대신 보낸 품목 ⑨작년 같은 주 ⑩요약 4칸 + 엑셀 · 이미지
// - 단위: 꽃 송이 · 생잎 g · 자스민잎 잎. 전체 출고율은 금액으로 셈(단위가 섞여서)
(function () {
  if (window.__erpSx) return; window.__erpSx = 1;
  const SLOT = '#erp-sx', SRC = 'ship.json', CK = 'erp_ship_cap', TODAY = '2026-12-16';
  const S = { d: null, err: '', key: '', wi: 0, msg: '', more: {}, note: {}, it: null };
  const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf = n => Math.round(n).toLocaleString('en-US');
  const won = n => { const a = Math.abs(n); return (n < 0 ? '−' : '') + (a >= 1e8 ? (Math.round(a / 1e6) / 100) + '억' : a >= 1e4 ? nf(a / 1e4) + '만' : nf(a)) + '원'; };
  const DAY = 864e5, WD = ['월', '화', '수', '목', '금', '토'];
  const dp = s => new Date(s + 'T00:00:00'), ds = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const add = (k, n) => ds(new Date(dp(k).getTime() + n * DAY));
  const md = k => (+k.slice(5, 7)) + '/' + (+k.slice(8, 10));
  const mon = k => { const d = dp(k), w = (d.getDay() + 6) % 7; d.setDate(d.getDate() - w); return ds(d); };
  const rt = (o, s) => o > 0 ? s / o * 100 : null;
  const rf = r => r == null ? '—' : (Math.round(r * 10) / 10) + '%';
  const pp = (a, b) => a == null || b == null ? null : Math.round((a - b) * 10) / 10;
  const ppf = v => v == null ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v) + '%p';
  const rc = r => r == null ? '#9AA7B5' : r >= 95 ? '#2E7D4F' : r >= 80 ? '#4F9A6A' : r >= 60 ? '#C9822B' : r >= 30 ? '#D9645A' : '#A12F25';
  const ico = { xl: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13l6 5M15 13l-6 5"/></svg>',
    img: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="10" r="2"/><path d="m21 17-5-5-9 8"/></svg>',
    cp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>' };

  // ---------- 자료 ----------
  function prep(D) {
    const NW = D.weeks.length, NI = D.items.length;
    D._it = Array.from({ length: NW }, () => Array.from({ length: NI }, () => [0, 0]));
    D._bz = Array.from({ length: NW }, () => ({}));
    D._sb = Array.from({ length: NW }, () => []);
    D.rows.forEach(([w, i, b, o, s]) => { const a = D._it[w][i]; a[0] += o; a[1] += s; const p = D.items[i].p, z = D._bz[w][b] || (D._bz[w][b] = [0, 0]); z[0] += o * p; z[1] += s * p; });
    D.subs.forEach(x => D._sb[x[0]].push(x));
    D._wk = D._it.map(L => L.reduce((t, [o, s], i) => { t[0] += o * D.items[i].p; t[1] += s * D.items[i].p; return t; }, [0, 0]));
    D._wi = {}; D.weeks.forEach((k, i) => { D._wi[k] = i; });
    D._cur = D._wi[mon(D.to || TODAY)]; if (D._cur == null) D._cur = NW - 1;
    return D;
  }
  const qty = (i, v) => { const u = S.d.items[i].u; return nf(v) + u; };
  const unitTxt = i => { const u = S.d.items[i].u; return u === 'g' ? '100g' : u === '잎' ? '100잎' : '1' + u; };
  function pick() {   // 달력에서 고른 주
    const D = S.d; let a = null;
    try { const c = window.__st && window.__st(), st = c && c.cb && c.cb.ship; const wk = (c && c.wk) || 0; a = st && st.a ? mon(st.a) : add(mon(TODAY), -7 * wk); } catch (e) {}
    if (!a) a = mon(TODAY);
    const i = D._wi[a]; return { a, wi: i == null ? D._cur : i, ok: i != null };
  }
  const isPart = wi => wi === S.d._cur && S.d.weeks[wi] === mon(TODAY);
  const wLab = wi => { const k = S.d.weeks[wi]; return md(k) + ' ~ ' + md(add(k, 6)); };
  const wRate = wi => rt(...S.d._wk[wi]);
  const iRate = (wi, i) => { const a = S.d._it[wi] && S.d._it[wi][i]; return a ? rt(a[0], a[1]) : null; };
  const lyOf = wi => { const k = add(S.d.weeks[wi], -364), j = S.d._wi[k]; return j == null ? null : j; };
  const missed = wi => S.d._it[wi].map(([o, s], i) => ({ i, o, s, q: o - s, v: (o - s) * S.d.items[i].p })).filter(x => x.o > 0);
  const full = wi => { const o = []; for (let j = wi - 1; j >= 0 && o.length < 8; j--) o.push(j); return o; };   // 앞 8주 (다 끝난 주)

  // ---------- 그리기 ----------
  const root = document.createElement('section'); root.className = 'sx'; root.setAttribute('aria-label', '출고율 한눈에 보기');
  const N = n => `<span class="sx-n" aria-hidden="true">${n}</span>`;
  const card = (n, t, sub, body, cls) => `<div class="sx-card${cls ? ' ' + cls : ''}"><h3>${N(n)}<span class="tt">${t}</span>${sub ? ` <small>${sub}</small>` : ''}</h3>${body}</div>`;
  const more = (k, n, lim) => n > lim ? `<button class="sx-more" data-sx="more" data-k="${k}" aria-expanded="${!!S.more[k]}">${S.more[k] ? '접기 ▴' : `다 보기 (${n}개) ▾`}</button>` : '';
  const spark = arr => { const n = arr.length; if (n < 2) return ''; const pts = arr.map((r, j) => r == null ? null : `${(j / (n - 1) * 100).toFixed(1)},${(100 - r).toFixed(1)}`);
    let segs = [], cur = []; pts.forEach(p => { if (p) cur.push(p); else { if (cur.length) segs.push(cur); cur = []; } }); if (cur.length) segs.push(cur);
    const last = arr[n - 1]; return `<svg class="sx-sp" viewBox="-3 -6 106 112" preserveAspectRatio="none" aria-hidden="true"><line x1="0" y1="20" x2="100" y2="20" class="gd"/>${segs.map(s => `<polyline points="${s.join(' ')}" stroke="${rc(last)}"/>`).join('')}</svg>`; };

  function tiles(wi) {
    const D = S.d, r = wRate(wi), pv = wi > 0 ? wRate(wi - 1) : null, ms = missed(wi), mv = ms.reduce((t, x) => t + x.v, 0), z = ms.filter(x => x.s === 0);
    const pvM = wi > 0 ? missed(wi - 1).reduce((t, x) => t + x.v, 0) : null, d = pp(r, pv);
    return `<div class="sx-tiles">
<div class="sx-tile hl"><span>${N(10)}이번 주 출고율</span><b style="color:${rc(r)}">${rf(r)}</b><em>주문 ${won(D._wk[wi][0])} 중 ${won(D._wk[wi][1])} 보냄</em></div>
<div class="sx-tile"><span>못 보내서 놓친 돈</span><b class="dn">${won(mv)}</b><em>${pvM == null ? '' : '지난주 ' + won(pvM)}</em></div>
<div class="sx-tile"><span>한 개도 못 보낸 품목</span><b${z.length ? ' class="dn"' : ''}>${z.length}개</b><em>${z.length ? esc(z.slice(0, 3).map(x => D.items[x.i].n).join(' · ')) + (z.length > 3 ? ' 외' : '') : '모두 조금은 보냈어요'}</em></div>
<div class="sx-tile"><span>지난주보다</span><b class="${d == null ? '' : d >= 0 ? 'up' : 'dn'}">${ppf(d)}</b><em>지난주 ${rf(pv)}</em></div></div>`;
  }
  // ① 주마다 흐름
  function trend(wi) {
    const D = S.d, W = []; for (let j = Math.max(0, wi - 11); j <= wi; j++) W.push(j);
    const bars = W.map(j => { const r = wRate(j); return `<div class="sx-tb${j === wi ? ' on' : ''}" title="${wLab(j)} ${rf(r)}"><b>${r == null ? '' : Math.round(r)}</b><i style="height:${Math.max(2, r || 0)}%;background:${rc(r)}"></i><span>${md(D.weeks[j])}</span></div>`; }).join('');
    const L = D.items.map((t, i) => { const arr = W.map(j => iRate(j, i)), cur = arr[arr.length - 1], prev = arr.slice(-5, -1).filter(x => x != null), avg = prev.length ? prev.reduce((a, b) => a + b, 0) / prev.length : null;
      return { i, cur, arr, avg, drop: cur != null && avg != null && avg - cur >= 15 }; }).filter(x => x.cur != null).sort((a, b) => a.cur - b.cur || (b.drop - a.drop));
    const lim = 8, show = S.more.tr ? L : L.slice(0, lim);
    const rows = show.map(x => `<div class="sx-tr"><span class="t">${esc(D.items[x.i].n)}${x.drop ? ' <em class="sx-dw" title="앞 4주 평균보다 15%p 넘게 떨어졌어요">↓<span class="lw"> 떨어짐</span></em>' : ''}</span>${spark(x.arr)}<b style="color:${rc(x.cur)}">${rf(x.cur)}</b><small>${x.avg == null ? '' : '4주 평균 ' + Math.round(x.avg) + '%'}</small></div>`).join('');
    return card(1, '주마다 출고율 흐름', '최근 12주 · 금액으로 셈', `<div class="sx-tbs" style="--n:${W.length}">${bars}</div><p class="sx-mu sm">막대 위 숫자 = 그 주 출고율(%) · 초록 95%↑ · 주황 60~80% · 빨강 60%↓</p><h4 class="sx-h4">품목마다 (낮은 순)</h4><div class="sx-trs">${rows}</div>${more('tr', L.length, lim)}`, 'wide');
  }
  // ② 놓친 돈
  function lost(wi) {
    const D = S.d, ms = missed(wi).filter(x => x.v > 0).sort((a, b) => b.v - a.v), tot = ms.reduce((t, x) => t + x.v, 0), mx = ms.length ? ms[0].v : 1, lim = 6, show = S.more.ls ? ms : ms.slice(0, lim);
    const W = []; for (let j = Math.max(0, wi - 7); j <= wi; j++) W.push(j); const wm = W.map(j => missed(j).reduce((t, x) => t + x.v, 0)), wx = Math.max(...wm, 1);
    const body = !ms.length ? '<p class="sx-ok">이번 주는 주문을 다 보냈어요 👍</p>' :
      `<p class="sx-big">${won(tot)}<small>이번 주 못 보낸 만큼</small></p><div class="sx-bl">${show.map(x => `<div class="sx-br"><span class="t">${esc(D.items[x.i].n)}<small>${qty(x.i, x.q)} 못 보냄</small></span><div class="br"><i style="width:${Math.max(2, x.v / mx * 100)}%"></i></div><b>${won(x.v)}</b></div>`).join('')}</div>${more('ls', ms.length, lim)}`;
    return card(2, '못 보낸 양 → 놓친 돈', '1단위 값 × 못 보낸 양', body + `<h4 class="sx-h4">주마다 놓친 돈 (8주)</h4><div class="sx-mb">${W.map((j, n) => `<div class="${j === wi ? 'on' : ''}" title="${wLab(j)} ${won(wm[n])}"><i style="height:${Math.max(2, wm[n] / wx * 100)}%"></i><span>${md(D.weeks[j])}</span></div>`).join('')}</div>`);
  }
  // ③ 거래처별
  function biz(wi) {
    const D = S.d, cur = D._bz[wi], L = Object.keys(cur).map(b => { const [o, s] = cur[b], r = rt(o, s);
      let bad = 0, seen = 0; for (let j = wi; j > wi - 4 && j >= 0; j--) { const z = D._bz[j][b]; if (z && z[0] > 0) { seen++; if (rt(z[0], z[1]) < 85) bad++; } }
      return { b: +b, o, s, r, bad: bad >= 3, seen }; }).filter(x => x.o > 0).sort((a, b) => a.r - b.r || b.o - a.o);
    const lim = 7, show = S.more.bz ? L : L.slice(0, lim), nb = L.filter(x => x.bad).length;
    const body = `${nb ? `<p class="sx-warn">⚠ ${nb}곳은 최근 4주 중 3주 넘게 85%도 못 받았어요 · 먼저 챙겨 주세요</p>` : '<p class="sx-ok">계속 덜 받은 거래처는 없어요</p>'}<div class="sx-bl">${show.map(x => `<div class="sx-br"><span class="t">${x.bad ? '⚠ ' : ''}${esc(D.biz[x.b])}<small>${won(x.o)} 중 ${won(x.s)}</small></span><div class="br"><i style="width:${Math.max(2, x.r)}%;background:${rc(x.r)}"></i></div><b style="color:${rc(x.r)}">${rf(x.r)}</b></div>`).join('')}</div>${more('bz', L.length, lim)}`;
    return card(3, '거래처별 출고율', '낮은 순 · 금액으로 셈', body);
  }
  // ④ 요일별
  function wday(wi) {
    const D = S.d, cur = D.wd[wi] || [], prev = full(wi), avg = WD.map((_, k) => { let o = 0, s = 0; prev.forEach(j => { const z = (D.wd[j] || [])[k]; if (z) { o += z[0]; s += z[1]; } }); return rt(o, s); });
    const now = WD.map((_, k) => cur[k] ? rt(cur[k][0], cur[k][1]) : null), lo = avg.reduce((m, r, k) => r != null && (m < 0 || r < avg[m]) ? k : m, -1);
    const lo2 = Math.min(...avg.concat(now).filter(x => x != null), 100), mn = Math.max(0, Math.floor((lo2 - 15) / 10) * 10), sc = r => Math.max(2, (r - mn) / (100 - mn) * 100);
    const bars = WD.map((w, k) => `<div class="sx-wd${k === lo ? ' lo' : ''}"><div class="pr"><i class="a" style="height:${avg[k] == null ? 0 : sc(avg[k])}%" title="8주 평균 ${rf(avg[k])}"></i><i class="b" style="height:${now[k] == null ? 0 : sc(now[k])}%;background:${rc(now[k])}" title="이번 주 ${rf(now[k])}"></i></div><b>${w}</b><small>${now[k] == null ? '—' : Math.round(now[k]) + '%'}</small><small class="m">${avg[k] == null ? '' : Math.round(avg[k]) + '%'}</small></div>`).join('');
    return card(4, '요일별 출고율', '이번 주 · 앞 8주 평균', `<p class="sx-leg"><span><i style="background:#2F6FA8"></i>이번 주</span><span><i style="background:#C9D6E3"></i>앞 8주 평균</span><span>막대 아래 = 이번 주 · 평균</span></p><div class="sx-wds">${bars}</div>${lo >= 0 ? `<p class="sx-mu"><b>${WD[lo]}요일</b> 출고율이 가장 낮아요 (평균 ${rf(avg[lo])}) · 그 전날 수확 · 입고를 조금 더 잡아 두면 좋아요</p>` : ''}<p class="sx-mu sm">막대 높이는 ${mn}%부터 100%까지예요${isPart(wi) ? ' · 이번 주는 아직 다 안 지났어요' : ''}</p>`);
  }
  // ⑤ 다음 주 예상
  const caps = () => { try { return JSON.parse(localStorage.getItem(CK) || '{}') || {}; } catch (e) { return {}; } };
  function fcRows() {
    const D = S.d, c = D._cur, last = [c - 1, c - 2, c - 3, c - 4].filter(j => j >= 0), ly = lyOf(c + 0 > 0 ? c : 0), C = caps();
    return D.items.map((t, i) => { const o = last.reduce((a, j) => a + D._it[j][i][0], 0) / (last.length || 1), s = last.reduce((a, j) => a + D._it[j][i][1], 0) / (last.length || 1);
      let k = 1; if (ly != null && D._it[ly + 1]) { const b = [ly - 1, ly - 2, ly - 3, ly - 4].filter(j => j >= 0).reduce((a, j) => a + D._it[j][i][0], 0) / 4, n = D._it[ly + 1][i][0]; if (b > 0 && n > 0) k = Math.min(1.4, Math.max(.7, n / b)); }
      const step = t.u === '송이' ? 10 : t.u === '잎' ? 100 : 100, f = Math.round(o * k / step) * step, cap = C[t.n] != null ? C[t.n] : Math.round(s / step) * step;
      return { i, f, cap, own: C[t.n] != null, k }; }).filter(x => x.f > 0);
  }
  function fcCalc(L) { return L.reduce((t, x) => { const g = Math.max(0, x.f - x.cap); t.q += g > 0 ? 1 : 0; t.v += g * S.d.items[x.i].p; return t; }, { q: 0, v: 0 }); }
  function nextw() {
    const D = S.d, L = fcRows(), k = add(D.weeks[D._cur], 7), T = fcCalc(L);
    const rows = L.map(x => { const g = x.f - x.cap; return `<div class="sx-fr" data-i="${x.i}"><span class="t"><span>${esc(D.items[x.i].n)}</span><small>${D.items[x.i].u}</small></span><b class="f">${nf(x.f)}</b><label><span class="sr">${esc(D.items[x.i].n)} 보낼 수 있는 양</span><input inputmode="numeric" data-sx="cap" data-n="${esc(D.items[x.i].n)}" value="${x.cap}" aria-label="${esc(D.items[x.i].n)} 보낼 수 있는 양(${D.items[x.i].u})"${x.own ? ' class="own"' : ''}></label><b class="g ${g > 0 ? 'dn' : 'up'}">${g > 0 ? '−' + nf(g) : '넉넉'}</b></div>`; }).join('');
    return card(5, `다음 주(${md(k)} ~ ${md(add(k, 6))}) 주문 예상 vs 보낼 수 있는 양`, '예상 = 최근 4주 평균 × 작년 이맘때 흐름',
      `<p class="sx-fsum" data-sx="fsum">${fsum(T)}</p><div class="sx-frs">${FH}${FH.replace('sx-fh', 'sx-fh h2')}${rows}</div><div class="sx-row"><p class="sx-mu sm">보낼 수 있는 양은 처음엔 최근 4주에 실제로 보낸 평균이에요 · 고친 숫자는 이 기기에만 저장돼요 (굵은 칸 = 고친 칸)</p><button class="sx-btn sm" data-sx="capx">처음 값으로</button></div>`, 'wide');
  }
  const FH = '<div class="sx-fh"><span>품목</span><span>주문 예상</span><span>보낼 수 있는 양</span><span>모자람</span></div>';
  const fsum = T => T.q ? `⚠ <b>${T.q}개 품목</b>이 모자랄 것 같아요 · 그대로면 약 <b>${won(T.v)}</b>어치를 못 보내요` : '✓ 적어 둔 양이면 다음 주 주문을 다 보낼 수 있어요';
  // ⑥ 늘 모자람 · 늘 넉넉
  function always(wi) {
    const D = S.d, W = [wi, ...full(wi)].slice(0, 8), L = D.items.map((t, i) => { const r = W.map(j => iRate(j, i)).filter(x => x != null); return { i, n: r.length, lo: r.filter(x => x < 80).length, hi: r.filter(x => x >= 90).length, avg: r.length ? r.reduce((a, b) => a + b, 0) / r.length : null }; }).filter(x => x.n >= 4);
    const lo = L.filter(x => x.lo >= Math.ceil(x.n * .6)).sort((a, b) => a.avg - b.avg), hi = L.filter(x => x.hi === x.n && x.avg >= 95).sort((a, b) => b.avg - a.avg);
    const li = (x, c) => `<li><span>${esc(D.items[x.i].n)}</span><b style="color:${rc(x.avg)}">평균 ${rf(x.avg)}</b><em>${c === 'lo' ? `${x.n}주 중 ${x.lo}주 80% 아래` : `${x.n}주 다 90% 넘게`}</em></li>`;
    return card(6, '늘 모자라는 · 늘 넉넉한 품목', `최근 ${W.length}주`,
      `<h4 class="sx-h4 dn">늘 모자라요 · 심을 양 · 입고를 늘려 보세요</h4>${lo.length ? `<ul class="sx-ol">${(S.more.al ? lo : lo.slice(0, 5)).map(x => li(x, 'lo')).join('')}</ul>${more('al', lo.length, 5)}` : '<p class="sx-ok">늘 모자라는 품목은 없어요</p>'}<h4 class="sx-h4 up">늘 넉넉해요 · 주문을 더 받아도 돼요</h4>${hi.length ? `<ul class="sx-ol">${hi.map(x => li(x, 'hi')).join('')}</ul>` : '<p class="sx-mu">늘 넉넉한 품목은 없어요</p>'}`);
  }
  // ⑦ 품절 안내
  function subOf(wi, i, used) {   // 같은 묶음 · 같은 단위에서 넉넉한 품목 · 여러 품목이 한 곳에 몰리지 않게 덜 쓴 것 먼저
    const D = S.d, t = D.items[i], C = [];
    D.items.forEach((x, j) => { if (j === i || x.g !== t.g || x.u !== t.u) return; const a = D._it[wi][j], r = a[0] > 0 ? rt(a[0], a[1]) : null; const ok = r == null ? always1(wi, j) : r >= 90; if (ok) C.push({ j, sc: (r == null ? 90 : r) * 1e6 + a[1] }); });
    if (!C.length) return null; C.sort((p, q) => ((used && used[p.j]) || 0) - ((used && used[q.j]) || 0) || q.sc - p.sc);
    if (used) used[C[0].j] = (used[C[0].j] || 0) + 1; return C[0].j;
  }
  const ro = w => { const c = w.charCodeAt(w.length - 1) - 0xAC00; if (c < 0 || c > 11171) return '(으)로'; const j = c % 28; return j === 0 || j === 8 ? '로' : '으로'; };
  function always1(wi, j) { const r = full(wi).slice(0, 4).map(k => iRate(k, j)).filter(x => x != null); return r.length >= 2 && r.reduce((a, b) => a + b, 0) / r.length >= 85; }
  function noteText(wi) {
    const D = S.d, L = missed(wi).map(x => ({ ...x, r: rt(x.o, x.s) })).filter(x => x.r < 60).sort((a, b) => a.r - b.r);
    if (!L.length) return '';
    const k = D.weeks[wi], used = {}, lines = L.map(x => { const n = D.items[x.i].n, j = subOf(wi, x.i, used), sb = j == null ? '' : ` → 대신 ${D.items[j].n}${ro(D.items[j].n)} 보내 드릴 수 있어요`;
      return x.s === 0 ? `· ${n}: 이번 주 물량이 없어요${sb}` : `· ${n}: 주문의 ${Math.round(x.r)}%만 보내 드릴 수 있어요${sb}`; });
    return `[허브다섯메] ${md(k)}(월) ~ ${md(add(k, 5))}(토) 출고 안내\n\n안녕하세요, 허브다섯메예요.\n날이 추워 아래 품목 수확이 적어요.\n${lines.join('\n')}\n\n대신 보내 드려도 괜찮으면 답장 주세요.\n불편을 드려 죄송해요. 감사합니다.`;
  }
  function soldout(wi) {
    const k = S.d.weeks[wi], base = noteText(wi), t = S.note[k] != null ? S.note[k] : base;
    if (!base) return card(7, '품절 안내 글 만들기', '', '<p class="sx-ok">이번 주는 60% 아래로 보낸 품목이 없어요 · 안내할 게 없어요</p>', 'wide');
    return card(7, '품절 안내 글 만들기', '60% 아래 품목 · 같은 묶음에서 넉넉한 품목을 대신 추천',
      `<textarea class="sx-ta" data-sx="note" rows="${Math.min(22, t.split('\n').length + 1)}" aria-label="품절 안내 글 (고칠 수 있어요)">${esc(t)}</textarea><div class="sx-row"><p class="sx-mu sm">글을 고쳐도 돼요 · 카톡에 붙여 넣어 거래처에 보내세요 (보내기는 사람이 해요)</p><span class="sx-tools2"><button class="sx-btn sm" data-sx="ntx"${S.note[k] == null ? ' disabled' : ''}>처음 글로</button><button class="sx-btn sm pri" data-sx="ncp">${ico.cp}<span>글 복사</span></button></span></div>`, 'wide');
  }
  // ⑧ 대신 보낸 품목
  function subst(wi) {
    const D = S.d, L = D._sb[wi], [o, s] = D._wk[wi], sv = L.reduce((t, x) => t + x[4] * D.items[x[1]].p, 0), r0 = rt(o, s), r1 = rt(o, s + sv);
    const body = !L.length ? '<p class="sx-mu">이번 주에 대신 보낸 기록은 없어요</p>' :
      `<p class="sx-big sm">${rf(r0)} → <span class="up">${rf(r1)}</span><small>대신 보낸 것까지 치면</small></p><ul class="sx-ol">${L.slice().sort((a, b) => b[4] * D.items[b[1]].p - a[4] * D.items[a[1]].p).slice(0, S.more.sb ? 99 : 6).map(x => `<li><span>${esc(D.items[x[1]].n)} → ${esc(D.items[x[2]].n)}</span><b>${qty(x[1], x[4])}</b><em>${esc(D.biz[x[3]])} · ${won(x[4] * D.items[x[1]].p)}어치</em></li>`).join('')}</ul>${more('sb', L.length, 6)}`;
    return card(8, '대신 보낸 품목', '모자란 품목 대신 같은 묶음 품목', body);
  }
  // ⑨ 작년 같은 주
  function lastyr(wi) {
    const D = S.d, ly = lyOf(wi); if (ly == null) return card(9, '작년 같은 주와 비교', '', '<p class="sx-mu">작년 같은 주 자료가 없어요</p>');
    const a = wRate(wi), b = wRate(ly), d = pp(a, b), L = D.items.map((t, i) => ({ i, a: iRate(wi, i), b: iRate(ly, i) })).filter(x => x.a != null && x.b != null).map(x => ({ ...x, d: x.a - x.b })).sort((p, q) => p.d - q.d), show = S.more.ly ? L : L.slice(0, 6);
    return card(9, '작년 같은 주와 비교', `작년 ${wLab(ly)}`, `<div class="sx-ly"><div><span>올해</span><b style="color:${rc(a)}">${rf(a)}</b></div><div><span>작년</span><b style="color:${rc(b)}">${rf(b)}</b></div><div><span>차이</span><b class="${d == null ? '' : d >= 0 ? 'up' : 'dn'}">${ppf(d)}</b></div></div>
<p class="sx-mu sm">${d != null && d < -5 ? '작년보다 낮아요 · 작년 이맘때도 모자랐는지 아래에서 보세요' : d != null && d > 5 ? '작년보다 잘 보내고 있어요' : '작년과 비슷해요'}</p><div class="sx-bl">${show.map(x => `<div class="sx-lr"><span class="t">${esc(D.items[x.i].n)}</span><span class="v">${rf(x.b)} → <b style="color:${rc(x.a)}">${rf(x.a)}</b></span><b class="${x.d >= 0 ? 'up' : 'dn'}">${ppf(Math.round(x.d * 10) / 10)}</b></div>`).join('')}</div>${more('ly', L.length, 6)}`);
  }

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
    return `<div class="sx-rxw"><section class="sx-rx" aria-label="${title}"><div class="sx-rail" role="tablist" aria-label="${title}">${L.map(x => `<button type="button" role="tab" data-sx="rx" data-g="${id}" data-k="${x[0]}" aria-selected="${x[0] === k}" class="${x[0] === k ? 'on' : ''}">${RI[x[2]] || ''}<b>${x[1]}</b>${x[3] != null && x[3] !== '' ? `<em class="${x[5] || ''}">${x[3]}</em>` : ''}</button>`).join('')}</div><div class="sx-rp" role="tabpanel">${cur[4]()}</div></section></div>`;
  }
  const two = (...h) => `<div class="sx-two">${h.join('')}</div>`;
  function render() {
    if (S.err) { root.innerHTML = `<div class="sx-card"><p class="sx-warn">출고율 자료를 못 읽었어요 (${esc(S.err)})</p><button class="sx-btn" data-sx="re">다시 읽기</button></div>`; return; }
    if (!S.d) { root.innerHTML = '<div class="sx-card"><p class="sx-mu">출고율 자료를 읽고 있어요…</p></div>'; return; }
    const P = pick(), wi = P.wi; S.wi = wi;
    const ae = document.activeElement, keep = ae && root.contains(ae) && ae.dataset && ae.dataset.sx ? [ae.dataset.sx, ae.dataset.k || ae.dataset.n || ''] : null;
    const head = `<div class="sx-hd"><h2>출고율 한눈에 보기</h2>${S.d.sample ? '<span class="sx-smp" title="진짜 주마다 발주 · 출고 기록을 받으면 바꿔 넣어요">예시 자료</span>' : ''}<span class="sx-tools"><button class="sx-btn" data-sx="xl">${ico.xl}<span>엑셀</span></button><button class="sx-btn" data-sx="img">${ico.img}<span>이미지</span></button></span></div>
<div class="sx-fm"><b>${wLab(wi)} 주</b>${isPart(wi) ? `<small>${md(TODAY)}(수)까지</small>` : ''}<span class="sx-mu">${P.ok ? '위 달력에서 고른 주를 따라가요' : '고른 주는 자료가 없어서 이번 주를 보여 드려요'} · 단위: 꽃 송이 · 생잎 g · 자스민잎 잎 · 전체는 금액으로 셈</span></div><p class="sx-msg" role="status">${esc(S.msg)}</p>`;
    root.innerHTML = head + tiles(wi) + rail('ship', '출고율 한눈에 보기', [
      ['tr', '주마다 흐름', 'trend', '', () => trend(wi)],
      ['wd', '요일 · 작년', 'cal', '', () => two(wday(wi), lastyr(wi))],
      ['ls', '놓친 돈 · 모자람', 'coin', (() => { const v = missed(wi).reduce((t, x) => t + Math.max(0, x.v), 0); return v ? won(v) : ''; })(), () => two(lost(wi), always(wi))],
      ['bz', '거래처별', 'users', '', () => biz(wi)],
      ['nx', '다음 주 예상', 'truck', (() => { const q = fcCalc(fcRows()).q; return q ? '⚠ ' + q : ''; })(), () => nextw(), 'w'],
      ['so', '품절 안내 · 대신', 'swap', '', () => two(soldout(wi), subst(wi))]]);
    if (keep) { const f = root.querySelector(`[data-sx="${keep[0]}"]` + (keep[1] ? `[data-k="${keep[1]}"],[data-sx="${keep[0]}"][data-n="${keep[1]}"]` : '')); if (f && !f.disabled) f.focus({ preventScroll: true }); }
  }

  // ---------- 엑셀 · 이미지 ----------
  function itemRows(wi) {
    const D = S.d, F = {}; fcRows().forEach(x => { F[x.i] = x; }); const ly = lyOf(wi);
    return D.items.map((t, i) => { const [o, s] = D._it[wi][i]; return { i, n: t.n, u: t.u, o, s, r: rt(o, s), q: o - s, v: (o - s) * t.p, pv: wi > 0 ? iRate(wi - 1, i) : null, ly: ly == null ? null : iRate(ly, i), f: F[i] ? F[i].f : '', cap: F[i] ? F[i].cap : '' }; })
      .filter(x => x.o > 0 || x.f);
  }
  const r1 = r => r == null ? '' : Math.round(r * 10) / 10;
  function csv() {
    const wi = S.wi, k = S.d.weeks[wi], rows = [['품목', '단위', '발주량', '출고량', '출고율(%)', '못 보낸 양', '놓친 돈(원)', '지난주 출고율(%)', '작년 같은 주 출고율(%)', '다음 주 주문 예상', '보낼 수 있는 양']];
    itemRows(wi).forEach(x => rows.push([x.n, x.u, x.o, x.s, r1(x.r), x.q, x.v, r1(x.pv), r1(x.ly), x.f, x.cap]));
    const [o, s] = S.d._wk[wi]; rows.push(['전체(금액)', '원', o, s, r1(rt(o, s)), o - s, o - s, '', '', '', '']);
    const txt = '﻿' + rows.map(r => r.map(c => /[",\n]/.test(String(c)) ? '"' + String(c).replace(/"/g, '""') + '"' : c).join(',')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' }));
    a.download = `허브다섯메_출고율_${k}.csv`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    say('엑셀 파일을 내려받았어요 (' + (rows.length - 2) + '품목)');
  }
  function image() {
    const wi = S.wi, D = S.d, R = itemRows(wi).filter(x => x.o > 0).sort((a, b) => a.r - b.r).slice(0, 20);
    const W = 760, H = 230 + R.length * 30 + 40, cv = document.createElement('canvas'), k = 2; cv.width = W * k; cv.height = H * k;
    const g = cv.getContext('2d'); g.scale(k, k); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    const F_ = (w, s) => `${w} ${s || 15}px "IBM Plex Sans KR","Noto Sans KR","Apple SD Gothic Neo",sans-serif`;
    g.fillStyle = '#1C2633'; g.font = F_(800, 26); g.fillText('출고율 한눈에 보기', 28, 48);
    g.font = F_(500); g.fillStyle = '#4B5768'; g.fillText(`${wLab(wi)} 주${isPart(wi) ? ' (' + md(TODAY) + '까지)' : ''}${D.sample ? ' · 예시 자료' : ''}`, 28, 76);
    const ms = missed(wi), r = wRate(wi), pv = wi > 0 ? wRate(wi - 1) : null;
    const T = [['이번 주 출고율', rf(r)], ['놓친 돈', won(ms.reduce((t, x) => t + x.v, 0))], ['0% 품목', ms.filter(x => x.s === 0).length + '개'], ['지난주보다', ppf(pp(r, pv))]];
    T.forEach((t, i) => { const x = 28 + i * 178; g.fillStyle = i === 0 ? '#EAF3FC' : '#F5F8FB'; g.fillRect(x, 96, 168, 80); g.fillStyle = '#4B5768'; g.font = F_(600, 13); g.fillText(t[0], x + 14, 120); g.fillStyle = '#1C2633'; g.font = F_(800, 22); g.fillText(t[1], x + 14, 158); });
    let y = 210; g.font = F_(700, 13); g.fillStyle = '#4B5768'; [['품목', 28], ['발주', 300], ['출고', 430], ['출고율', 540], ['놓친 돈', 732]].forEach(([t, x], i) => { if (i) g.fillText(t, x - g.measureText(t).width, y); else g.fillText(t, x, y); });
    y += 26; R.forEach(x => { g.font = F_(600, 14); g.fillStyle = '#1C2633'; g.fillText(x.n, 28, y);
      const rr = (t, X, c) => { g.fillStyle = c || '#1C2633'; g.fillText(t, X - g.measureText(t).width, y); };
      rr(nf(x.o) + x.u, 300, '#4B5768'); rr(nf(x.s) + x.u, 430, '#4B5768'); g.font = F_(800, 14); rr(rf(x.r), 540, rc(x.r)); g.font = F_(600, 14); rr(x.v ? won(x.v) : '—', 732, x.v ? '#A12F25' : '#4B5768');
      g.strokeStyle = '#EEF3F8'; g.beginPath(); g.moveTo(28, y + 10); g.lineTo(W - 28, y + 10); g.stroke(); y += 30; });
    g.font = F_(500, 12); g.fillStyle = '#8693A3'; g.fillText('허브다섯메 ERP · 출고율 · 꽃 송이 · 생잎 g · 자스민잎 잎', 28, H - 16);
    cv.toBlob(async b => { try { if (navigator.clipboard && window.ClipboardItem) { await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]); say('그림을 복사했어요 · 카톡 창에 붙여 넣으면 돼요'); return; } } catch (e) {}
      const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `출고율_${D.weeks[wi]}.png`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); say('그림 파일을 내려받았어요'); }, 'image/png');
  }
  let mt = 0; const say = m => { S.msg = m; const e = root.querySelector('.sx-msg'); if (e) e.textContent = m; clearTimeout(mt); mt = setTimeout(() => { S.msg = ''; const e2 = root.querySelector('.sx-msg'); if (e2) e2.textContent = ''; }, 4000); };

  // ---------- 누르기 · 적기 ----------
  root.addEventListener('click', async e => {
    const b = e.target.closest('[data-sx]'); if (!b || b.tagName === 'INPUT' || b.tagName === 'TEXTAREA') return; const k = b.dataset.sx;
    if (k === 'rx') { try { localStorage.setItem(RK(b.dataset.g), b.dataset.k); } catch (x) {} render(); const r = root.querySelector('.sx-rx'); if (r && r.getBoundingClientRect().top < 0) r.scrollIntoView({ block: 'start' }); const f = root.querySelector(`[data-sx="rx"][data-k="${b.dataset.k}"]`); if (f) f.focus({ preventScroll: true }); return; }
    if (k === 'more') { S.more[b.dataset.k] = !S.more[b.dataset.k]; render(); }
    else if (k === 'xl') csv();
    else if (k === 'img') image();
    else if (k === 're') load();
    else if (k === 'capx') { try { localStorage.removeItem(CK); } catch (x) {} render(); say('보낼 수 있는 양을 처음 값(최근 4주 평균)으로 돌렸어요'); }
    else if (k === 'ntx') { delete S.note[S.d.weeks[S.wi]]; render(); say('처음 안내 글로 돌렸어요'); }
    else if (k === 'ncp') { const ta = root.querySelector('[data-sx="note"]'), t = ta ? ta.value : ''; let ok = false;
      try { if (navigator.clipboard) { await navigator.clipboard.writeText(t); ok = true; } } catch (x) {}
      if (!ok && ta) { ta.focus(); ta.select(); try { ok = document.execCommand('copy'); } catch (x) {} }
      say(ok ? '안내 글을 복사했어요 · 카톡에 붙여 넣으세요' : '복사가 안 됐어요 · 글을 길게 눌러 복사해 주세요'); }
  });
  root.addEventListener('input', e => {
    const t = e.target, k = t.dataset && t.dataset.sx;
    if (k === 'note') { S.note[S.d.weeks[S.wi]] = t.value; const x = root.querySelector('[data-sx="ntx"]'); if (x) x.disabled = false; return; }
    if (k !== 'cap') return;
    const C = caps(), v = String(t.value).replace(/[^\d]/g, ''); if (v === '') delete C[t.dataset.n]; else C[t.dataset.n] = +v;
    try { localStorage.setItem(CK, JSON.stringify(C)); } catch (x) {}
    t.classList.toggle('own', v !== '');
    const L = fcRows(), row = t.closest('.sx-fr'), x = L.find(z => S.d.items[z.i].n === t.dataset.n);   // 칸은 다시 그리지 않고 옆 숫자만 바꿔요
    if (row && x) { const g = x.f - x.cap, gb = row.querySelector('.g'); gb.className = 'g ' + (g > 0 ? 'dn' : 'up'); gb.textContent = g > 0 ? '−' + nf(g) : '넉넉'; }
    const fs = root.querySelector('[data-sx="fsum"]'); if (fs) fs.innerHTML = fsum(fcCalc(L));
  });
  root.addEventListener('keydown', e => {
    if (e.key === 'Escape' && e.target.dataset && (e.target.dataset.sx === 'cap' || e.target.dataset.sx === 'note')) { e.preventDefault(); e.stopPropagation(); e.target.blur(); }
  });

  // ---------- 모양 ----------
  const st = document.createElement('style'); st.textContent = `
.sx-rxw{container-type:inline-size;min-width:0}
.sx-rx{display:grid;grid-template-columns:fit-content(300px) minmax(0,1fr);gap:0;border:1px solid #DCE6F1;border-radius:18px;background:#fff;min-width:0}
.sx-rail{display:grid;gap:4px;align-content:start;padding:12px 10px;position:sticky;top:12px;align-self:start}
.sx-rail button{font:inherit;font-size:14.5px;text-align:left;border:0;border-radius:12px;background:none;color:#1C2633;min-height:44px;padding:6px 10px 6px 12px;display:flex;align-items:center;gap:9px;cursor:pointer;line-height:1.3}
.sx-rail button svg{width:19px;height:19px;flex:none;color:#8693A3}
.sx-rail button b{font-weight:600;flex:1;min-width:0;white-space:nowrap}
.sx-rail button em{font-style:normal;flex:none;font-size:12px;font-weight:800;background:#EEF3F8;color:#4B5768;border-radius:99px;padding:1px 8px;white-space:nowrap}
.sx-rail button em.w{background:#FFF1E6;color:#8A3110}
.sx-rail button:hover:not(.on){background:#F5F8FB}
.sx-rail button.on{background:#EAF3FC;color:#2F6FA8}.sx-rail button.on b{font-weight:800}.sx-rail button.on svg{color:#2F6FA8}
.sx-rail button:focus-visible{outline:2px solid #2F6FA8;outline-offset:1px}
.sx-rp{min-width:0;padding:16px 18px 18px;container-type:inline-size;border-left:1px solid #E3EAF2}
.sx-rp .sx-card{border:0;border-radius:0;padding:0;background:none;box-shadow:none}
.sx-two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px 0}.sx-two>*{min-width:0}.sx-two>*+*{border-left:1px solid #E3EAF2;padding-left:20px;margin-left:20px}
.sx-two:has(>.wide){grid-template-columns:minmax(0,1fr)}.sx-two:has(>.wide)>*+*{border-left:0;padding-left:0;margin-left:0;border-top:1px solid #E3EAF2;padding-top:16px}
@container (max-width:640px){.sx-two{grid-template-columns:minmax(0,1fr)}.sx-two>*+*{border-left:0;padding-left:0;margin-left:0;border-top:1px solid #E3EAF2;padding-top:16px}}
@container (max-width:700px){.sx-rx{grid-template-columns:minmax(0,1fr)}.sx-rail{position:static;display:flex;flex-wrap:wrap;gap:6px;padding:12px 12px 10px;border-right:0;border-bottom:1px solid #E3EAF2}.sx-rail::-webkit-scrollbar{display:none}.sx-rail button{flex:none;min-height:40px;border:1px solid #C6D6E6;border-radius:99px;padding:0 12px;font-size:14px;white-space:nowrap}.sx-rail button.on{border-color:#2F6FA8}.sx-rail button b{flex:none}.sx-rp{padding:14px 12px 16px;border-left:0}}

#erp-sx{container-type:inline-size}
.sx{background:#fff;border-radius:22px;border:1px solid #DCE6F1;padding:20px 22px 22px;color:#1C2633;font:inherit;line-height:1.45;box-sizing:border-box;display:flex;flex-direction:column;gap:16px}
.sx *{box-sizing:border-box}.sx button{font:inherit;cursor:pointer;color:inherit}
.sx-hd{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px}.sx-hd h2{margin:0;font-size:22px;font-weight:700}
.sx-smp{font-size:12px;font-weight:700;color:#8A3110;background:#FFF1E6;border:1px solid #F3C7A8;border-radius:99px;padding:3px 10px;white-space:nowrap}
.sx-tools{margin-left:auto;display:flex;gap:8px;align-items:center}.sx-tools2{display:flex;gap:8px;flex-wrap:wrap}
.sx-btn{min-height:40px;padding:0 14px;border-radius:12px;border:1px solid #C6D6E6;background:#fff;font-size:14px;font-weight:600;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.sx-btn svg{width:17px;height:17px;flex:none}.sx-btn.sm{min-height:36px;padding:0 12px;font-size:13px}.sx-btn.pri{background:#2F6FA8;border-color:#2F6FA8;color:#fff}.sx-btn:disabled{opacity:.4;cursor:default}
.sx-n{display:inline-grid;place-items:center;min-width:22px;height:22px;padding:0 5px;border-radius:99px;background:#EAF3FC;color:#2F6FA8;font-size:12px;font-weight:800;flex:none}
.sx-msg{font-size:13px;color:#2E7D4F;font-weight:600;margin:0}.sx-msg:empty{display:none}
.sx-fm{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;background:#F5F8FB;border-radius:14px;padding:8px 12px;font-size:14px}
.sx-fm>b{font-size:16px;white-space:nowrap}.sx-fm small{font-size:12px;color:#4B5768;font-weight:600}
.sx-tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.sx-tile{background:#F5F8FB;border-radius:18px;padding:14px 16px;display:flex;flex-direction:column;gap:2px;min-width:0}.sx-tile.hl{background:#EAF3FC}
.sx-tile>span{font-size:13px;color:#4B5768;font-weight:600;display:flex;align-items:center;gap:6px}.sx-tile b{font-size:24px;font-weight:800;letter-spacing:-.3px;white-space:nowrap}.sx-tile em{font-style:normal;font-size:12px;color:#4B5768;overflow:hidden;text-overflow:ellipsis}
.sx .up{color:#1F6B3F}.sx .dn{color:#A12F25}
.sx-g2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px}
.sx-card{border:1px solid #DCE6F1;border-radius:18px;padding:14px 16px;min-width:0;display:flex;flex-direction:column;gap:8px}
.sx-card h3{margin:0;font-size:16px;font-weight:800;display:flex;align-items:center;gap:8px;flex-wrap:wrap}.sx-card h3 .tt{min-width:0;flex:0 1 auto}.sx-card h3 small{font-size:12.5px;font-weight:500;color:#4B5768}
.sx-h4{margin:6px 0 0;font-size:14px;font-weight:800}
.sx-mu{font-size:13.5px;color:#4B5768;margin:0}.sx-mu.sm{font-size:12px}.sx-mu b{color:#1C2633}
.sx-ok{font-size:13.5px;color:#1F6B3F;font-weight:600;margin:0}
.sx-warn{font-size:13.5px;color:#8A3110;background:#FFF1E6;border-radius:12px;padding:8px 12px;margin:0;font-weight:600}
.sx-big{margin:0;font-size:26px;font-weight:800;letter-spacing:-.3px}.sx-big small{font-size:13px;font-weight:600;color:#4B5768;margin-left:6px}.sx-big.sm{font-size:20px}
.sx-more{align-self:flex-start;border:0;background:#F5F8FB;border-radius:10px;min-height:34px;padding:0 12px;font-size:13px;font-weight:700;color:#2F6FA8}
.sx-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;justify-content:space-between}.sx-row .sx-mu{flex:1 1 220px}
.sx-tbs{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:4px;height:150px}
.sx-tb{display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:2px;min-width:0;border-radius:8px;padding-top:2px}
.sx-tb i{display:block;width:70%;max-width:30px;border-radius:4px 4px 2px 2px}.sx-tb b{font-size:11.5px;font-variant-numeric:tabular-nums}.sx-tb span{font-size:10.5px;color:#4B5768;white-space:nowrap}
.sx-tb.on{background:#EAF3FC;outline:2px solid #9CC2E6}.sx-tb.on span{color:#1C2633;font-weight:800}
.sx-trs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 22px}
.sx-tr{display:grid;grid-template-columns:minmax(0,1fr) 84px 4.2em 6.4em;gap:8px;align-items:center;font-size:14px;min-height:34px;border-bottom:1px solid #EEF3F8}
.sx-tr .t{font-weight:700;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.sx-tr b{text-align:right;font-variant-numeric:tabular-nums}.sx-tr small{font-size:11.5px;color:#4B5768;white-space:nowrap}
.sx-dw{font-style:normal;font-size:11.5px;font-weight:800;color:#A12F25;background:#FBE9E7;border-radius:99px;padding:1px 6px}
.sx-sp{width:84px;height:26px;display:block;overflow:visible}.sx-sp polyline,.sx-sp line{fill:none;vector-effect:non-scaling-stroke;stroke-width:1.8;stroke-linejoin:round;stroke-linecap:round}.sx-sp .gd{stroke:#DCE6F1;stroke-width:1;stroke-dasharray:3 3}
.sx-bl{display:flex;flex-direction:column;gap:6px}
.sx-br{display:grid;grid-template-columns:minmax(0,9em) minmax(50px,1fr) auto;gap:8px;align-items:center}
.sx-br .t{font-size:13.5px;font-weight:700;display:flex;flex-direction:column;line-height:1.25;min-width:0}.sx-br .t>*{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.sx-br .t small{font-size:11.5px;font-weight:500;color:#4B5768}
.sx-br .br{height:14px;background:#EEF3F8;border-radius:99px;overflow:hidden}.sx-br .br i{display:block;height:100%;background:#D9645A;border-radius:99px}
.sx-br>b{font-size:14px;font-variant-numeric:tabular-nums;white-space:nowrap;text-align:right;min-width:4.2em}
.sx-mb{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:4px;height:70px}
.sx-mb>div{display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:2px;min-width:0}.sx-mb i{display:block;width:60%;max-width:22px;background:#E8A39C;border-radius:3px 3px 1px 1px}
.sx-mb span{font-size:10.5px;color:#4B5768;white-space:nowrap}.sx-mb .on i{background:#A12F25}.sx-mb .on span{color:#1C2633;font-weight:800}
.sx-leg{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12.5px;color:#4B5768;margin:0}.sx-leg span{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}.sx-leg i{width:12px;height:12px;border-radius:3px;display:inline-block}
.sx-wds{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:6px}
.sx-wd{display:flex;flex-direction:column;align-items:center;gap:1px;border-radius:10px;padding:4px 0;min-width:0}.sx-wd.lo{background:#FBE9E7}
.sx-wd .pr{display:flex;align-items:flex-end;justify-content:center;gap:3px;height:110px;width:100%}.sx-wd .pr i{display:block;width:30%;max-width:16px;border-radius:3px 3px 1px 1px}.sx-wd .pr i.a{background:#C9D6E3}
.sx-wd b{font-size:13.5px}.sx-wd small{font-size:12px;font-weight:700;font-variant-numeric:tabular-nums}.sx-wd small.m{font-weight:500;color:#4B5768}
.sx-ly{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.sx-ly>div{background:#F5F8FB;border-radius:12px;padding:8px 12px;display:flex;flex-direction:column;min-width:0}.sx-ly span{font-size:12.5px;color:#4B5768;font-weight:600}.sx-ly b{font-size:20px;font-weight:800;white-space:nowrap}
.sx-lr{display:grid;grid-template-columns:minmax(0,1fr) auto 5.2em;gap:8px;align-items:center;font-size:13.5px;min-height:30px;border-bottom:1px solid #EEF3F8}
.sx-lr .t{font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.sx-lr .v{color:#4B5768;white-space:nowrap;font-variant-numeric:tabular-nums}.sx-lr>b{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.sx-ol{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}
.sx-ol li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:0 8px;align-items:center;font-size:14px;border-bottom:1px solid #EEF3F8;padding-bottom:4px}
.sx-ol li span{font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.sx-ol li b{font-variant-numeric:tabular-nums;white-space:nowrap}.sx-ol li em{grid-column:1/-1;font-style:normal;font-size:12px;color:#4B5768}
.sx-h4.dn{color:#A12F25}.sx-h4.up{color:#1F6B3F}
.sx-fsum{margin:0;font-size:14px;background:#F5F8FB;border-radius:12px;padding:8px 12px}
.sx-fh,.sx-fr{display:grid;grid-template-columns:minmax(0,1fr) 7em 9em 6em;gap:10px;align-items:center}
.sx-fh{font-size:12px;font-weight:700;color:#4B5768;min-height:24px}.sx-fh span:not(:first-child){text-align:right}
.sx-frs{display:grid;grid-template-columns:minmax(0,1fr);gap:2px 26px}
.sx-fr{font-size:14px;min-height:44px;border-bottom:1px solid #EEF3F8}.sx-fr .t{font-weight:700;min-width:0;display:flex;flex-direction:column;line-height:1.2}.sx-fr .t span{white-space:normal;word-break:keep-all}.sx-fr .t small{font-weight:500;color:#4B5768;font-size:11.5px}
.sx-fr b{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.sx-fr input{width:100%;height:38px;border-radius:10px;border:1px solid #C6D6E6;padding:0 10px;font:inherit;font-size:16px;text-align:right;font-variant-numeric:tabular-nums;color:#1C2633;background:#fff}
.sx-fr input.own{border-color:#2F6FA8;font-weight:800;background:#F3F8FD}
.sx .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.sx-ta{width:100%;border:1px solid #C6D6E6;border-radius:12px;padding:10px 12px;font:inherit;font-size:15px;line-height:1.55;color:#1C2633;resize:vertical;min-height:140px}
.sx-card.wide{grid-column:1/-1}
.sx-fh.h2{display:none}
@container (min-width:860px){.sx-frs{grid-template-columns:repeat(2,minmax(0,1fr))}.sx-fh.h2{display:grid}}
@container (max-width:900px){.sx-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}.sx-trs{grid-template-columns:minmax(0,1fr)}}
@container (max-width:760px){.sx{padding:14px 12px 16px}.sx-g2{grid-template-columns:minmax(0,1fr)}.sx-tools{margin-left:0}.sx-hd h2{font-size:20px}.sx-fm .sx-mu{flex-basis:100%}}
@container (max-width:480px){.sx-tr .t,.sx-lr .t{white-space:normal;overflow:visible;line-height:1.25}.sx-tr{grid-template-columns:minmax(0,1fr) 60px 4em}.sx-tr small{grid-column:1/-1;margin-top:-6px}.sx-sp{width:60px}
 .sx-fh,.sx-fr{grid-template-columns:minmax(0,1fr) minmax(0,1.2fr) minmax(0,.9fr);gap:2px 8px}.sx-fh span:first-child{display:none}.sx-fr{padding:6px 0}.sx-fr .t{grid-column:1/-1;flex-direction:row;align-items:baseline;gap:6px}.sx-fr b.f{text-align:left}.sx-fh span:nth-child(2){text-align:left}.sx-dw .lw{display:none}.sx-fr input{padding:0 6px}.sx-fh span{font-size:11px}
 .sx-tbs{height:130px;gap:2px}.sx-tb b{font-size:10px}.sx-tb span{font-size:9.5px}.sx-br{grid-template-columns:minmax(0,7.5em) minmax(40px,1fr) auto}}
@container (max-width:420px){.sx-tile{padding:12px}.sx-tile b{font-size:19px}.sx-tile em{font-size:11.5px}.sx-card{padding:12px}.sx-big{font-size:22px}.sx-ly b{font-size:17px}.sx-wd .pr{height:90px}.sx-tb:nth-child(odd):not(.on) span{visibility:hidden}}
@container (max-width:340px){.sx-tiles{gap:8px}.sx-tile b{font-size:17px}.sx-btn span{display:none}.sx-btn{padding:0 10px}.sx-tools2 .sx-btn span{display:inline}.sx-ly{gap:4px}.sx-ly>div{padding:6px 8px}
 .sx-fr{font-size:13.5px}}

.sx-big small{display:inline-block}
@container (max-width:420px){.sx-tb,.sx-mb>div{position:relative;padding-bottom:14px}.sx-tb span,.sx-mb span{position:absolute;bottom:0;left:50%;transform:translateX(-50%);font-size:9.5px}.sx-mb>div:nth-child(odd):not(.on) span{visibility:hidden}.sx-mb{height:80px}}
`;

  // ---------- 자료 · 붙이기 ----------
  async function load() { S.err = ''; render(); try { const r = await fetch(SRC + '?t=' + Date.now(), { cache: 'no-cache' }); if (!r.ok) throw new Error(r.status); S.d = prep(await r.json()); } catch (e) { S.err = String(e && e.message || e); } S.key = ''; tick(); render(); }
  let started = false, q = 0;
  function tick() { q = 0; const sl = document.querySelector(SLOT); if (!sl) return;
    if (root.parentNode !== sl) sl.appendChild(root);
    if (!started) { started = true; load(); return; }
    if (S.d) { const P = pick(), key = P.a + '|' + P.wi; if (key !== S.key) { S.key = key; render(); } } }
  const boot = () => { document.head.appendChild(st); new MutationObserver(() => { if (!q) q = requestAnimationFrame(tick); }).observe(document.body, { childList: true, subtree: true, characterData: true }); tick(); setInterval(() => { if (!document.hidden && root.isConnected) tick(); }, 700); };
  if (document.body) boot(); else document.addEventListener('DOMContentLoaded', boot);
})();
