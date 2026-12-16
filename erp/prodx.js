// 허브다섯메 ERP · 제품통계 '품목 · 거래처 분석' (사용자 요청 2026-12-16 '20가지 전부 · 한눈에')
// - 자료: erp/sales.json {items, biz, rows: [날짜, 거래처 번호, 품목 번호, 옵션 번호, 수량, 금액], prev(작년 같은 때), recv(미수), ship(이번 주 발주 · 출고)}
//   sample: true면 '예시 자료' 띠가 떠요 (tools/erp_sample_sales.py가 만든 지어낸 줄)
// - 자리: 제품통계 탭 달력 아래 빈 칸 #erp-px[data-keep] (dc.js가 안 건드려요) · 기간은 그 달력(state.cb.prod)을 따라가요
// - 20가지: ①품목 → 거래처 몫 ②옵션별 ③개수 · 금액 · 횟수 ④상위 5곳 + 나머지 ⑤한 곳 몰림 ⚠ ⑥거래처 × 품목 표 ⑦권할 품목
//   ⑧같이 팔리는 품목 ⑨앞 · 뒤 절반 비교 ⑩끊긴 거래처 ⑪다음 주문 예상 ⑫요일 흐름 ⑬작년 같은 때 ⑭거래처별 단가 ⑮0원 줄
//   ⑯미수금 같이 ⑰출고율 연결 ⑱다음 주 필요량 ⑲품목 찾기(초성 · 치는 중간) ⑳엑셀 · 이미지
(function () {
  if (window.__erpPx) return; window.__erpPx = 1;
  const SLOT = '#erp-px', SRC = 'sales.json';
  const S = { d: null, err: '', item: null, opt: -1, m: 'q', q: '', all: false, rest: false, biz: null, hmAll: false, msg: '', key: '' };
  const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf = n => Math.round(n).toLocaleString('en-US');
  const won = n => n >= 1e8 ? (Math.round(n / 1e6) / 100) + '억' : n >= 1e4 ? nf(n / 1e4) + '만' : nf(n);
  const pc = (a, b) => b ? Math.round(a / b * 1000) / 10 : 0;
  const DAY = 864e5, dp = s => new Date(s + 'T00:00:00'), ds = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const md = s => { const d = dp(s); return (d.getMonth() + 1) + '/' + d.getDate(); };
  const WD = ['일', '월', '화', '수', '목', '금', '토'];
  const MT = { q: ['수량', '많이 가져간 순'], a: ['금액', '돈을 많이 낸 순'], n: ['횟수', '자주 주문한 순'] };
  const SH = ['#2F6FA8', '#4E8DC6', '#7FB0DD', '#A9CBEA', '#CFE1F2'];   // 몫 막대 색 (진한 → 연한), 나머지는 회색

  // ---------- 찾기 (허브아이 h5Match와 같은 방식: 띄어쓰기 무시 · 가운데 글자 · 초성 · 치는 중간 · 다른 표기) ----------
  const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', JUN = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ', JON = ['', 'ㄱ', 'ㄲ', 'ㄱㅅ', 'ㄴ', 'ㄴㅈ', 'ㄴㅎ', 'ㄷ', 'ㄹ', 'ㄹㄱ', 'ㄹㅁ', 'ㄹㅂ', 'ㄹㅅ', 'ㄹㅌ', 'ㄹㅍ', 'ㄹㅎ', 'ㅁ', 'ㅂ', 'ㅂㅅ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
  const jamo = s => [...s].map(c => { const k = c.charCodeAt(0) - 0xAC00; if (k < 0 || k > 11171) return c; return CHO[k / 588 | 0] + JUN[(k % 588) / 28 | 0] + JON[k % 28]; }).join('');
  const cho = s => [...s].map(c => { const k = c.charCodeAt(0) - 0xAC00; return k < 0 || k > 11171 ? c : CHO[k / 588 | 0]; }).join('');
  const norm = s => String(s || '').replace(/\s+/g, '').replace(/쟈/g, '자').replace(/챠/g, '차').replace(/바실/g, '바질').toLowerCase();
  function hit(name, q) {   // 맞으면 [시작, 끝] (글자 자리), 아니면 null
    const n = norm(name), k = norm(q); if (!k) return [0, 0];
    let i = n.indexOf(k); if (i >= 0) return [i, i + k.length];
    if (/^[ㄱ-ㅎ]+$/.test(k)) { i = cho(n).indexOf(k); return i >= 0 ? [i, i + k.length] : null; }
    const jk = jamo(k); for (let a = 0; a < n.length; a++) if (jamo(n.slice(a)).startsWith(jk)) { let b = a + 1; while (b < n.length && jamo(n.slice(a, b)).length < jk.length) b++; return [a, b]; }
    return null;
  }
  function hl(name, q) {   // 형광펜 (띄어쓰기 없는 이름이라 글자 자리가 그대로예요)
    const h = q && hit(name, q); if (!h || h[0] === h[1] || /\s/.test(name)) return esc(name);
    return esc(name.slice(0, h[0])) + '<mark>' + esc(name.slice(h[0], h[1])) + '</mark>' + esc(name.slice(h[1]));
  }

  // ---------- 기간 (제품통계 달력) ----------
  function period() {
    const D = S.d; let a = D.from, b = D.to;
    try { const st = window.__st && window.__st(); const c = st && st.cb && st.cb.prod; if (c && c.a) { a = c.a; b = c.b || c.a; if (b < a) [a, b] = [b, a]; } } catch (e) {}
    if (a < D.from) a = D.from; if (b > D.to) b = D.to; if (b < a) b = a;
    return { a, b };
  }
  const PU = t => t && t.u === 'g' ? 100 : t && t.u === '잎' ? 100 : 1;   // 단가는 g · 잎이면 100g · 100잎마다
  const val = (r, m) => m === 'a' ? r[5] : m === 'n' ? 1 : r[4];

  // ---------- 계산 ----------
  function calc() {
    const D = S.d, P = period(), I = D.items, B = D.biz;
    const R = D.rows.filter(r => r[0] >= P.a && r[0] <= P.b);
    const nd = Math.round((dp(P.b) - dp(P.a)) / DAY) + 1, mid = ds(new Date(dp(P.a).getTime() + Math.floor(nd / 2) * DAY));
    // 품목별 합
    const it = I.map((x, i) => ({ i, n: x.n, u: x.u, o: x.o, q: 0, a: 0, nn: 0, by: {}, h1: 0, h2: 0 }));
    R.forEach(r => { const t = it[r[2]]; t.q += r[4]; t.a += r[5]; t.nn++; t.by[r[1]] = (t.by[r[1]] || 0) + r[5]; if (r[0] < mid) t.h1 += val(r, S.m); else t.h2 += val(r, S.m); });
    it.forEach(t => { const tops = Object.values(t.by).sort((x, y) => y - x); t.top = t.a ? tops[0] / t.a : 0; t.topBiz = +Object.keys(t.by).sort((x, y) => t.by[y] - t.by[x])[0];
      t.v = S.m === 'a' ? t.a : S.m === 'n' ? t.nn : t.q; t.tr = t.h1 && nd >= 4 ? Math.round((t.h2 - t.h1) / t.h1 * 100) : null; });
    return { P, R, it, nd, mid, I, B };
  }
  function detail(C) {
    const D = S.d, ii = S.item, P = C.P;
    const R = C.R.filter(r => r[2] === ii && (S.opt < 0 || r[3] === S.opt));
    const by = {}; R.forEach(r => { const o = by[r[1]] || (by[r[1]] = { b: r[1], q: 0, a: 0, n: 0, h1: 0, h2: 0, pr: {}, z: [] }); o.q += r[4]; o.a += r[5]; o.n++; if (r[0] < C.mid) o.h1 += val(r, S.m); else o.h2 += val(r, S.m);
      if (r[5] > 0) { const u = Math.round(r[5] / r[4] * PU(C.I[ii])); o.pr[u] = (o.pr[u] || 0) + r[4]; } else o.z.push(r); });
    const L = Object.values(by).map(o => Object.assign(o, { v: S.m === 'a' ? o.a : S.m === 'n' ? o.n : o.q })).sort((x, y) => y.v - x.v);
    const tot = L.reduce((t, o) => t + o.v, 0), totQ = L.reduce((t, o) => t + o.q, 0), totA = L.reduce((t, o) => t + o.a, 0);
    // ⑩ ⑪ 주문 간격 (자료 전체 · 기간 끝 기준)
    const end = P.b, all = D.rows.filter(r => r[2] === ii && r[0] <= end), dts = {};
    all.forEach(r => { (dts[r[1]] = dts[r[1]] || new Set()).add(r[0]); });
    const cad = Object.keys(dts).map(b => { const a = [...dts[b]].sort(), gaps = []; for (let k = 1; k < a.length; k++) gaps.push((dp(a[k]) - dp(a[k - 1])) / DAY);
      const g = gaps.length ? gaps.reduce((s, x) => s + x, 0) / gaps.length : null, last = a[a.length - 1], since = Math.round((dp(end) - dp(last)) / DAY);
      return { b: +b, n: a.length, g, last, since, next: g ? ds(new Date(dp(last).getTime() + Math.round(g) * DAY)) : null }; });
    const lost = cad.filter(c => c.g && c.n >= 3 && c.g <= 10 && c.since >= Math.max(10, c.g * 2.5)).sort((x, y) => y.since - x.since);
    const nexts = cad.filter(c => c.g && c.n >= 3 && !lost.includes(c) && c.next >= end).sort((x, y) => x.next < y.next ? -1 : 1).slice(0, 5);
    // ⑫ 요일
    const wd = [0, 0, 0, 0, 0, 0, 0]; R.forEach(r => { wd[dp(r[0]).getDay()] += val(r, S.m); });
    // ⑬ 작년 같은 때
    const pa = String(+P.a.slice(0, 4) - 1) + P.a.slice(4), pb = String(+P.b.slice(0, 4) - 1) + P.b.slice(4);
    const PR = (D.prev || []).filter(r => r[2] === ii && r[0] >= pa && r[0] <= pb && (S.opt < 0 || r[3] === S.opt));
    const lastY = PR.reduce((t, r) => t + val(r, S.m), 0);
    // ⑭ 단가
    const allP = []; L.forEach(o => Object.keys(o.pr).forEach(u => { for (let k = 0; k < Math.min(o.pr[u], 50); k++) allP.push(+u); }));
    allP.sort((x, y) => x - y); const med = allP.length ? allP[allP.length >> 1] : 0;
    const zero = []; L.forEach(o => o.z.forEach(r => zero.push({ b: o.b, d: r[0], q: r[4] })));
    // ⑧ 같이 팔리는 품목
    const bset = new Set(L.map(o => o.b)), co = {};
    C.R.forEach(r => { if (r[2] !== ii && bset.has(r[1])) (co[r[2]] = co[r[2]] || new Set()).add(r[1]); });
    const cos = Object.keys(co).map(k => ({ i: +k, n: co[k].size, p: pc(co[k].size, bset.size) })).filter(x => x.n >= 2).sort((x, y) => y.n - x.n).slice(0, 5);
    // ⑱ 다음 주 필요량 = 기간 끝 앞 4주 주문량 ÷ 4 (거래처 · 옵션별)
    const w4 = ds(new Date(dp(end).getTime() - 27 * DAY)), RW = D.rows.filter(r => r[2] === ii && r[0] >= w4 && r[0] <= end);
    const wk = Math.max(1, Math.min(4, Math.round((dp(end) - dp(w4 < D.from ? D.from : w4)) / DAY / 7) || 1));
    const needO = {}; RW.forEach(r => { needO[r[3]] = (needO[r[3]] || 0) + r[4]; });
    const need = Object.keys(needO).map(o => ({ o: +o, q: Math.round(needO[o] / wk) })).sort((x, y) => y.q - x.q);
    return { R, L, tot, totQ, totA, lost, nexts, wd, lastY, PR, med, zero, cos, bset, need, wk };
  }

  // ---------- 그리기 ----------
  const root = document.createElement('section'); root.className = 'px'; root.setAttribute('aria-label', '품목 · 거래처 분석');
  const st = document.createElement('style'); st.textContent = `
.px-rxw{container-type:inline-size;min-width:0}
.px-rx{display:grid;grid-template-columns:fit-content(300px) minmax(0,1fr);gap:0;border:1px solid #DCE6F1;border-radius:18px;background:#fff;min-width:0}
.px-rail{display:grid;gap:4px;align-content:start;padding:12px 10px;position:sticky;top:12px;align-self:start}
.px-rail button{font:inherit;font-size:14.5px;text-align:left;border:0;border-radius:12px;background:none;color:#1C2633;min-height:44px;padding:6px 10px 6px 12px;display:flex;align-items:center;gap:9px;cursor:pointer;line-height:1.3}
.px-rail button svg{width:19px;height:19px;flex:none;color:#8693A3}
.px-rail button b{font-weight:600;flex:1;min-width:0;white-space:nowrap}
.px-rail button em{font-style:normal;flex:none;font-size:12px;font-weight:800;background:#EEF3F8;color:#4B5768;border-radius:99px;padding:1px 8px;white-space:nowrap}
.px-rail button em.w{background:#FFF1E6;color:#8A3110}
.px-rail button:hover:not(.on){background:#F5F8FB}
.px-rail button.on{background:#EAF3FC;color:#2F6FA8}.px-rail button.on b{font-weight:800}.px-rail button.on svg{color:#2F6FA8}
.px-rail button:focus-visible{outline:2px solid #2F6FA8;outline-offset:1px}
.px-rp{min-width:0;padding:16px 18px 18px;container-type:inline-size;border-left:1px solid #E3EAF2}
.px-rp .px-card{border:0;border-radius:0;padding:0;background:none;box-shadow:none}
.px-two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px 0}.px-two>*{min-width:0}.px-two>*+*{border-left:1px solid #E3EAF2;padding-left:20px;margin-left:20px}
.px-two:has(>.wide){grid-template-columns:minmax(0,1fr)}.px-two:has(>.wide)>*+*{border-left:0;padding-left:0;margin-left:0;border-top:1px solid #E3EAF2;padding-top:16px}
@container (max-width:640px){.px-two{grid-template-columns:minmax(0,1fr)}.px-two>*+*{border-left:0;padding-left:0;margin-left:0;border-top:1px solid #E3EAF2;padding-top:16px}}
@container (max-width:700px){.px-rx{grid-template-columns:minmax(0,1fr)}.px-rail{position:static;display:flex;flex-wrap:wrap;gap:6px;padding:12px 12px 10px;border-right:0;border-bottom:1px solid #E3EAF2}.px-rail::-webkit-scrollbar{display:none}.px-rail button{flex:none;min-height:40px;border:1px solid #C6D6E6;border-radius:99px;padding:0 12px;font-size:14px;white-space:nowrap}.px-rail button.on{border-color:#2F6FA8}.px-rail button b{flex:none}.px-rp{padding:14px 12px 16px;border-left:0}}
.px-rp .px-card h4:first-child{font-size:16px}

#erp-px{container-type:inline-size}
.px{background:#fff;border-radius:22px;border:1px solid #DCE6F1;padding:20px 22px 22px;color:#1C2633;font:inherit;line-height:1.45;box-sizing:border-box}
.px *{box-sizing:border-box}.px button{font:inherit;cursor:pointer;color:inherit}
.px mark{background:#FFE08A;color:inherit;border-radius:3px;padding:0 1px}
.px-h{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px}
.px-h h2{margin:0;font-size:22px;font-weight:700;letter-spacing:-.2px}
.px-sub{font-size:13px;color:#4B5768}
.px-smp{font-size:12px;font-weight:700;color:#8A3110;background:#FFF1E6;border:1px solid #F3C7A8;border-radius:99px;padding:3px 10px;white-space:nowrap}
.px-tools{margin-left:auto;display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.px-seg{display:inline-flex;background:#EEF3F8;border-radius:12px;padding:3px;gap:2px}
.px-seg button{border:0;background:transparent;border-radius:9px;min-height:38px;padding:0 12px;font-size:14px;font-weight:600;color:#33465C;white-space:nowrap}
.px-seg button[aria-pressed=true]{background:#fff;color:#1C2633;box-shadow:0 1px 3px rgba(20,40,70,.15)}
.px-btn{min-height:40px;padding:0 14px;border-radius:12px;border:1px solid #C6D6E6;background:#fff;font-size:14px;font-weight:600;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.px-btn svg{width:17px;height:17px;flex:none}
.px-msg{font-size:13px;color:#2E7D4F;font-weight:600;min-height:0}
.px-msg:empty{display:none}
.px-g{display:grid;grid-template-columns:280px minmax(0,1fr);gap:18px;margin-top:16px}
.px-side{display:flex;flex-direction:column;gap:8px;min-width:0}
.px-q{position:relative}.px-q input{width:100%;height:44px;border-radius:12px;border:1px solid #C6D6E6;padding:0 12px 0 38px;font:inherit;font-size:15px;color:#1C2633;background:#fff}
.px-q input:focus{outline:2px solid #2F6FA8;outline-offset:1px}
.px-q svg{position:absolute;left:12px;top:13px;width:18px;height:18px;color:#4B5768}
.px-list{display:flex;flex-direction:column;gap:2px;max-height:640px;overflow:auto;scrollbar-width:none}.px-list::-webkit-scrollbar{display:none}
.px-it{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 8px;align-items:center;text-align:left;border:1px solid transparent;background:transparent;border-radius:12px;padding:9px 10px;width:100%}
.px-it:hover{background:#F3F7FB}.px-it[aria-pressed=true]{background:#EAF3FC;border-color:#9CC2E6}
.px-it b{font-size:15px;font-weight:700;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.px-it .v{font-size:14px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
.px-it .s{grid-column:1/-1;display:flex;align-items:center;gap:6px;min-width:0}
.px-bar{flex:1;height:6px;border-radius:9px;background:#EEF3F8;overflow:hidden;min-width:30px}.px-bar i{display:block;height:100%;background:#7FB0DD;border-radius:9px}
.px-tag{font-size:11.5px;font-weight:700;border-radius:99px;padding:1px 7px;white-space:nowrap}
.t-up{color:#1F6B3F;background:#E5F2EA}.t-dn{color:#A12F25;background:#FBE9E7}.t-warn{color:#8A3110;background:#FFF1E6}.t-mi{color:#6B4B00;background:#FFF4D1}
.px-more{border:0;background:none;color:#2F6FA8;font-size:14px;font-weight:700;padding:8px 10px;text-align:left}
.px-none{font-size:14px;color:#4B5768;padding:10px}
.px-main{min-width:0;display:flex;flex-direction:column;gap:14px}
.px-top{display:flex;flex-wrap:wrap;align-items:flex-end;gap:8px 16px}
.px-top h3{margin:0;font-size:24px;font-weight:800}
.px-kpi{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:14px;color:#4B5768}.px-kpi b{color:#1C2633;font-size:16px}
.px-chips{display:flex;flex-wrap:wrap;gap:6px}
.px-chip{min-height:36px;padding:0 12px;border-radius:99px;border:1px solid #C6D6E6;background:#fff;font-size:13.5px;font-weight:600;white-space:nowrap}
.px-chip[aria-pressed=true]{background:#2F6FA8;border-color:#2F6FA8;color:#fff}
.px-card{border:1px solid #DCE6F1;border-radius:18px;padding:14px 16px;background:#fff;min-width:0}
.px-card h4{margin:0 0 10px;font-size:15px;font-weight:800;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.px-card h4 small{font-size:12px;font-weight:500;color:#4B5768}
.px-n{display:inline-grid;place-items:center;min-width:22px;height:22px;border-radius:99px;background:#EAF3FC;color:#2F6FA8;font-size:12px;font-weight:800;padding:0 6px}
.px-stack{display:flex;height:22px;border-radius:8px;overflow:hidden;background:#EEF3F8;margin:2px 0 12px}
.px-stack i{display:block;height:100%;min-width:2px}
.px-sh{display:flex;flex-direction:column}
.px-sr{display:grid;grid-template-columns:14px minmax(0,1fr) auto auto;gap:4px 10px;align-items:center;padding:8px 2px;border-top:1px solid #EEF3F8;font-size:14px}
.px-sr:first-child{border-top:0}
.px-sr .dot{width:12px;height:12px;border-radius:4px}
.px-sr .nm{min-width:0;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.px-sr .nm b{font-weight:700;overflow-wrap:anywhere}
.px-sr .q{font-variant-numeric:tabular-nums;font-weight:700;white-space:nowrap;text-align:right}
.px-sr .p{font-variant-numeric:tabular-nums;font-weight:800;color:#2F6FA8;white-space:nowrap;text-align:right;min-width:52px}
.px-sr .x{grid-column:2/-1;font-size:12.5px;color:#4B5768;display:flex;gap:4px 10px;flex-wrap:wrap}
.px-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
.px-ln{display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-top:1px solid #EEF3F8;font-size:14px}
.px-ln:first-of-type{border-top:0}
.px-ln span{min-width:0;overflow-wrap:anywhere}.px-ln b{white-space:nowrap;font-variant-numeric:tabular-nums}
.px-ln .up{color:#1F6B3F}.px-ln .dn{color:#A12F25}
.px-mu{font-size:13px;color:#4B5768;margin:0}
.px-wd{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:6px;align-items:end;height:110px;margin-top:4px}
.px-wd div{display:flex;flex-direction:column;align-items:center;gap:4px;height:100%;justify-content:flex-end;font-size:12px;color:#4B5768}
.px-wd i{display:block;width:100%;max-width:34px;border-radius:7px 7px 3px 3px;background:#A9CBEA}
.px-wd .pk i{background:#2F6FA8}.px-wd .pk{color:#1C2633;font-weight:800}
.px-big{font-size:22px;font-weight:800;font-variant-numeric:tabular-nums}
.px-rate{height:12px;border-radius:9px;background:#EEF3F8;overflow:hidden;margin:6px 0}.px-rate i{display:block;height:100%;border-radius:9px}
.px-hm{margin-top:18px}
.px-hmw{overflow:auto;border:1px solid #DCE6F1;border-radius:14px;scrollbar-width:none}.px-hmw::-webkit-scrollbar{display:none}
.px-hmt{border-collapse:separate;border-spacing:0;font-size:13px;min-width:100%}
.px-hmt th,.px-hmt td{padding:0;border-bottom:1px solid #EEF3F8;white-space:nowrap}
.px-hmt thead th{position:sticky;top:0;background:#F3F7FB;font-weight:700;color:#33465C;padding:8px 6px;text-align:center;font-size:12.5px;z-index:1}
.px-hmt thead th button{border:0;background:none;font-weight:700;padding:2px 4px;border-radius:6px}
.px-hmt thead th button[aria-pressed=true]{background:#2F6FA8;color:#fff}
.px-hmt th[scope=row]{position:sticky;left:0;background:#fff;text-align:left;z-index:1;border-right:1px solid #EEF3F8}
.px-hmt th[scope=row] button{border:0;background:none;padding:8px 10px;font-weight:700;text-align:left;width:100%;min-height:36px;display:flex;align-items:center;gap:6px}
.px-hmt th[scope=row] button[aria-pressed=true]{background:#EAF3FC;color:#1d4f7c}
.px-hmt thead th:first-child{left:0;z-index:2;text-align:left;padding-left:10px}
.px-hmt td button{border:0;width:100%;min-width:62px;min-height:36px;padding:0 6px;font-variant-numeric:tabular-nums;font-size:12.5px;font-weight:600}
.px-hmt td button:focus-visible,.px-hmt th button:focus-visible,.px-it:focus-visible,.px-chip:focus-visible,.px-btn:focus-visible,.px-seg button:focus-visible{outline:3px solid #2F6FA8;outline-offset:-2px}
.px-hmt td.cur button{box-shadow:inset 0 0 0 2px #E08A5E}
.px-rec{margin-top:12px}
.px-leg{display:flex;align-items:center;gap:6px;font-size:12px;color:#4B5768;margin:8px 0 0}
.px-leg i{display:inline-block;width:70px;height:10px;border-radius:5px;background:linear-gradient(90deg,#F3F7FB,#2F6FA8)}
@container (max-width:760px){
  .px{padding:16px 14px 18px;border-radius:18px}
  .px-g{grid-template-columns:minmax(0,1fr)}
  .px-list{max-height:none}
  .px-list.short .px-it:nth-child(n+6){display:none}
  .px-tools{margin-left:0;width:100%}
  .px-h h2{font-size:20px}
  .px-top h3{font-size:21px}
  .px-cards{grid-template-columns:minmax(0,1fr)}
}
@container (min-width:761px){.px-more.mob{display:none}}
@container (max-width:380px){.px-seg button{padding:0 9px;font-size:13px}.px-sr{grid-template-columns:12px minmax(0,1fr) auto;}.px-sr .q{display:none}.px-btn span{display:none}}
`;
  const IC = {
    s: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg>',
    x: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3v5h5M9 13l4 4M13 13l-4 4"/></svg>',
    i: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="m20.5 16-5-5-9 8.5"/></svg>',
  };
  const unitOf = (t) => S.m === 'a' ? '원' : S.m === 'n' ? '번' : t.u;
  const fmtV = (v, t) => S.m === 'a' ? won(v) + '원' : nf(v) + (S.m === 'n' ? '번' : t.u);
  const late = b => { const r = S.d.recv && S.d.recv[S.d.biz[b]]; if (!r || r[0] < 1000000) return null; const d = r[1] ? Math.round((dp(S.d.to) - dp(S.d.to.slice(0, 5) + r[1])) / DAY) : 999; return d >= 14 ? { mi: r[0], last: r[1] } : null; };

  function itemList(C) {
    const L = C.it.filter(t => t.nn).map(t => ({ t, h: hit(t.n, S.q) })).filter(x => x.h);
    const ov = t => S.m === 'q' ? t.a : t.v;   // 수량은 팩 · g · 잎이 섞여서 순서 · 막대는 금액으로 (사용자 요청 2026-12-16 생잎은 g)
    if (S.q) L.sort((x, y) => x.h[0] - y.h[0] || ov(y.t) - ov(x.t)); else L.sort((x, y) => ov(y.t) - ov(x.t));
    const mx = Math.max(1, ...L.map(x => ov(x.t)));
    if (!L.length) return '<p class="px-none">찾는 품목이 없어요</p>';
    return L.map(({ t }) => `<button type="button" class="px-it" data-px="it" data-i="${t.i}" aria-pressed="${t.i === S.item}"><b>${hl(t.n, S.q)}</b><span class="v">${fmtV(t.v, t)}</span><span class="s"><span class="px-bar"><i style="width:${Math.max(3, ov(t) / mx * 100)}%"></i></span>${t.top >= .5 ? `<span class="px-tag t-warn" title="${esc(S.d.biz[t.topBiz])}이(가) ${Math.round(t.top * 100)}%를 가져가요">⚠ 한 곳 ${Math.round(t.top * 100)}%</span>` : ''}${t.tr == null ? '' : t.tr >= 15 ? `<span class="px-tag t-up">↑${t.tr}%</span>` : t.tr <= -15 ? `<span class="px-tag t-dn">↓${-t.tr}%</span>` : ''}</span></button>`).join('');
  }
  function shareCard(C, t, X) {
    const top = X.L.slice(0, 5), rest = X.L.slice(5), rv = rest.reduce((s, o) => s + o.v, 0);
    const seg = top.map((o, k) => `<i style="width:${pc(o.v, X.tot)}%;background:${SH[k]}" title="${esc(C.B[o.b])} ${pc(o.v, X.tot)}%"></i>`).join('') + (rv ? `<i style="width:${pc(rv, X.tot)}%;background:#C9D2DC" title="나머지 ${pc(rv, X.tot)}%"></i>` : '');
    const row = (o, k, sub) => { const tr = o.h1 && C.nd >= 4 ? Math.round((o.h2 - o.h1) / o.h1 * 100) : null, lt = late(o.b);
      return `<div class="px-sr"><span class="dot" style="background:${sub ? '#C9D2DC' : SH[k]}"></span><span class="nm"><b>${esc(C.B[o.b])}</b>${tr == null ? (o.h1 ? '' : o.h2 && C.nd >= 4 ? '<span class="px-tag t-up">새로</span>' : '') : tr >= 20 ? `<span class="px-tag t-up">↑${tr}%</span>` : tr <= -20 ? `<span class="px-tag t-dn">↓${-tr}%</span>` : ''}${lt ? `<span class="px-tag t-mi" title="미수 ${nf(lt.mi)}원 · 마지막 입금 ${lt.last ? lt.last.replace('-', '/') : '없음'}">미수 ${won(lt.mi)} · 입금 ${lt.last ? '늦음' : '없음'}</span>` : ''}</span><span class="q">${nf(o.q)}${t.u} · ${won(o.a)}원</span><span class="p">${pc(o.v, X.tot)}%</span><span class="x"><span>${o.n}번 주문</span><span>${PU(t)}${t.u} ${Object.keys(o.pr).map(u => nf(u)).join(' · ') || '—'}원</span></span></div>`; };
    return `<div class="px-card"><h4><span class="px-n">1</span>누가 얼마나 가져갔나 <small>${MT[S.m][0]} 기준 · ${X.L.length}곳</small></h4>
<div class="px-stack" role="img" aria-label="거래처 몫 막대">${seg}</div>
<div class="px-sh">${top.map((o, k) => row(o, k)).join('')}${rest.length ? (S.rest ? rest.map(o => row(o, 5, 1)).join('') : `<div class="px-sr"><span class="dot" style="background:#C9D2DC"></span><span class="nm"><b>그 밖의 ${rest.length}곳</b></span><span class="q">${nf(rest.reduce((s, o) => s + o.q, 0))}${t.u}</span><span class="p">${pc(rv, X.tot)}%</span></div>`) : ''}</div>
${rest.length ? `<button type="button" class="px-more" data-px="rest" aria-expanded="${S.rest}">${S.rest ? '나머지 접기 ▴' : `나머지 ${rest.length}곳 다 보기 ▾`}</button>` : ''}</div>`;
  }
  function cards(C, t, X) {
    const out = [];
    // ⑨ 앞 · 뒤 절반
    const ch = X.L.filter(o => o.h1 || o.h2).map(o => ({ o, d: o.h2 - o.h1 })).sort((x, y) => Math.abs(y.d) - Math.abs(x.d)).slice(0, 5);
    out.push(`<div class="px-card"><h4><span class="px-n">9</span>늘거나 준 곳 <small>${md(C.P.a)}~ 앞 절반 → ${md(C.mid)}~ 뒤 절반</small></h4>${C.nd < 4 ? '<p class="px-mu">기간이 짧아 비교하지 않아요 (4일 이상 골라 주세요)</p>' : ch.length ? ch.map(({ o, d }) => `<div class="px-ln"><span>${esc(C.B[o.b])}</span><b class="${d >= 0 ? 'up' : 'dn'}">${d >= 0 ? '+' : '−'}${fmtV(Math.abs(d), t)}${o.h1 ? ` (${d >= 0 ? '+' : '−'}${Math.abs(Math.round(d / o.h1 * 100))}%)` : ''}</b></div>`).join('') : '<p class="px-mu">달라진 곳이 없어요</p>'}</div>`);
    // ⑩ ⑪
    out.push(`<div class="px-card"><h4><span class="px-n">10</span>연락해 볼 곳 <small>늘 사다가 끊긴 곳</small></h4>${X.lost.length ? X.lost.slice(0, 5).map(c => `<div class="px-ln"><span>${esc(C.B[c.b])}<br><small class="px-mu">보통 ${Math.round(c.g)}일마다 · 마지막 ${md(c.last)}</small></span><b class="dn">${c.since}일째 없음</b></div>`).join('') : '<p class="px-mu">끊긴 거래처가 없어요 👍</p>'}
<h4 style="margin-top:12px"><span class="px-n">11</span>다음 주문 예상</h4>${X.nexts.length ? X.nexts.map(c => `<div class="px-ln"><span>${esc(C.B[c.b])} <small class="px-mu">${Math.round(c.g)}일마다</small></span><b>${md(c.next)}(${WD[dp(c.next).getDay()]})</b></div>`).join('') : '<p class="px-mu">주문이 3번 이상인 곳이 없어 짐작하기 어려워요</p>'}</div>`);
    // ⑫ ⑬
    const W = [1, 2, 3, 4, 5, 6], mx = Math.max(1, ...W.map(k => X.wd[k])), pk = W.reduce((a, k) => X.wd[k] > X.wd[a] ? k : a, 1);
    const yo = X.lastY ? Math.round((X.tot - X.lastY) / X.lastY * 100) : null;
    out.push(`<div class="px-card"><h4><span class="px-n">12</span>요일 흐름 <small>${MT[S.m][0]} · ${WD[pk]}요일에 가장 많아요</small></h4><div class="px-wd" role="img" aria-label="요일별 막대">${W.map(k => `<div class="${k === pk ? 'pk' : ''}"><span>${X.wd[k] ? (S.m === 'a' ? won(X.wd[k]) : nf(X.wd[k])) : ''}</span><i style="height:${Math.max(4, X.wd[k] / mx * 70)}px"></i>${WD[k]}</div>`).join('')}</div>
<h4 style="margin-top:12px"><span class="px-n">13</span>작년 같은 때 <small>${md(C.P.a)} ~ ${md(C.P.b)}</small></h4>${X.PR.length ? `<div class="px-ln"><span>작년 ${fmtV(X.lastY, t)} → 올해 ${fmtV(X.tot, t)}</span><b class="${yo >= 0 ? 'up' : 'dn'}">${yo >= 0 ? '+' : '−'}${Math.abs(yo)}%</b></div>` : '<p class="px-mu">작년 같은 때 자료가 없어요</p>'}</div>`);
    // ⑭ ⑮ ⑯
    const low = X.L.filter(o => Object.keys(o.pr).some(u => X.med && +u < X.med * .85)).map(o => ({ o, u: Math.min(...Object.keys(o.pr).map(Number)) }));
    const lateL = X.L.map(o => ({ o, l: late(o.b) })).filter(x => x.l).sort((x, y) => y.l.mi - x.l.mi).slice(0, 4);
    out.push(`<div class="px-card"><h4><span class="px-n">14</span>거래처마다 단가 <small>보통 ${PU(t) > 1 ? PU(t) : 1}${t.u}에 ${X.med ? nf(X.med) + '원' : '—'}</small></h4>${low.length ? low.slice(0, 4).map(({ o, u }) => `<div class="px-ln"><span>${esc(C.B[o.b])}</span><b class="dn">${nf(u)}원 (${Math.round((u - X.med) / X.med * 100)}%)</b></div>`).join('') + '<p class="px-mu">보통보다 15% 넘게 싸게 준 곳이에요</p>' : '<p class="px-mu">모두 비슷한 값에 팔았어요</p>'}
<h4 style="margin-top:12px"><span class="px-n">15</span>0원으로 적힌 줄</h4>${X.zero.length ? X.zero.slice(0, 4).map(z => `<div class="px-ln"><span>${esc(C.B[z.b])} · ${md(z.d)}</span><b class="dn">${nf(z.q)}${t.u} 0원</b></div>`).join('') : '<p class="px-mu">없어요 👍</p>'}
<h4 style="margin-top:12px"><span class="px-n">16</span>많이 가져가는데 입금이 늦은 곳</h4>${lateL.length ? lateL.map(({ o, l }) => `<div class="px-ln"><span>${esc(C.B[o.b])} <small class="px-mu">${pc(o.v, X.tot)}% 가져감</small></span><b>미수 ${won(l.mi)}원</b></div>`).join('') : '<p class="px-mu">없어요</p>'}</div>`);
    // ⑧
    out.push(`<div class="px-card"><h4><span class="px-n">8</span>같이 사는 품목 <small>${t.n}을(를) 산 ${X.bset.size}곳 중</small></h4>${X.cos.length ? X.cos.map(c => `<div class="px-ln"><span>${esc(C.I[c.i].n)}</span><b>${c.n}곳 · ${c.p}%</b></div>`).join('') + '<p class="px-mu">묶어서 권하기 좋아요</p>' : '<p class="px-mu">같이 산 품목이 없어요</p>'}</div>`);
    // ⑰ ⑱
    const sh = S.d.ship && S.d.ship[t.n], rate = sh && sh[0] ? Math.round(sh[1] / sh[0] * 1000) / 10 : null;
    const down = X.L.filter(o => o.h1 && o.h2 < o.h1).sort((x, y) => (y.h1 - y.h2) - (x.h1 - x.h2)).slice(0, 3);
    out.push(`<div class="px-card"><h4><span class="px-n">17</span>출고율 <small>${esc(S.d.shipWeek || '이번 주')}</small></h4>${rate == null ? '<p class="px-mu">이번 주 발주 · 출고 자료가 없는 품목이에요</p>' : `<div class="px-big">${rate}%</div><div class="px-rate"><i style="width:${Math.min(100, rate)}%;background:${rate >= 80 ? '#2F6FA8' : rate >= 50 ? '#E0A35E' : '#D06A4F'}"></i></div><p class="px-mu">발주 ${nf(sh[0])}${t.u === '팩' ? '' : t.u} · 보냄 ${nf(sh[1])}${t.u === '팩' ? '' : t.u} · 남은 양 ${nf(sh[0] - sh[1])}${t.u === '팩' ? '' : t.u}</p>${rate < 80 && down.length ? `<p class="px-mu" style="margin-top:6px"><b style="color:#1C2633">더 권해 볼 곳</b> · 요즘 덜 가져간 ${down.map(o => esc(C.B[o.b])).join(' · ')}</p>` : ''}`}
<h4 style="margin-top:12px"><span class="px-n">18</span>다음 주 필요량 <small>최근 ${X.wk}주 평균</small></h4>${X.need.length ? `<div class="px-big">약 ${nf(X.need.reduce((s, x) => s + x.q, 0))}${t.u}</div>${X.need.length > 1 ? X.need.map(x => `<div class="px-ln"><span>${esc(t.o[x.o] || '')}</span><b>${nf(x.q)}${t.u}</b></div>`).join('') : ''}` : '<p class="px-mu">최근 4주 주문이 없어요</p>'}</div>`);
    return out;
  }
  function heat(C) {
    const items = C.it.filter(t => t.nn).sort((x, y) => y.v - x.v).slice(0, S.hmAll ? 99 : 10);
    const bt = {}; C.R.forEach(r => { bt[r[1]] = (bt[r[1]] || 0) + val(r, S.m); });
    const bz = Object.keys(bt).map(Number).sort((x, y) => bt[y] - bt[x]).slice(0, S.hmAll ? 99 : 12);
    const cell = {}; let mx = 1; C.R.forEach(r => { const k = r[1] + ':' + r[2]; cell[k] = (cell[k] || 0) + val(r, S.m); });
    bz.forEach(b => items.forEach(t => { mx = Math.max(mx, cell[b + ':' + t.i] || 0); }));
    const col = v => { if (!v) return ['#fff', '#9AA7B5']; const a = Math.sqrt(v / mx); return [`rgba(47,111,168,${(0.08 + a * 0.85).toFixed(2)})`, a > .55 ? '#fff' : '#1C2633']; };
    const nb = Object.keys(bt).length, ni = C.it.filter(t => t.nn).length;
    return `<div class="px-hm"><div class="px-h"><h2 style="font-size:18px"><span class="px-n">6</span> 거래처 × 품목 표</h2><span class="px-sub">${MT[S.m][0]} · 진할수록 많이 · 칸을 누르면 위에 그 품목이, 거래처 이름을 누르면 아래에 권할 품목이 나와요</span>${nb > 12 || ni > 10 ? `<button type="button" class="px-btn" data-px="hm" style="margin-left:auto" aria-expanded="${S.hmAll}">${S.hmAll ? '줄여 보기' : `전부 보기 (${nb}곳 · ${ni}품목)`}</button>` : ''}</div>
<div class="px-hmw" style="margin-top:10px"><table class="px-hmt"><thead><tr><th scope="col">거래처</th>${items.map(t => `<th scope="col"><button type="button" data-px="it" data-i="${t.i}" aria-pressed="${t.i === S.item}">${esc(t.n)}</button></th>`).join('')}</tr></thead><tbody>
${bz.map(b => `<tr><th scope="row"><button type="button" data-px="biz" data-b="${b}" aria-pressed="${b === S.biz}">${esc(C.B[b])}${late(b) ? '<span class="px-tag t-mi">미수</span>' : ''}</button></th>${items.map(t => { const v = cell[b + ':' + t.i] || 0, [bg, fg] = col(v); return `<td class="${t.i === S.item ? 'cur' : ''}"><button type="button" data-px="cell" data-i="${t.i}" data-b="${b}" style="background:${bg};color:${fg}" aria-label="${esc(C.B[b])} · ${esc(t.n)} ${v ? fmtV(v, t) : '없음'}">${v ? (S.m === 'a' ? won(v) : nf(v)) : '·'}</button></td>`; }).join('')}</tr>`).join('')}
</tbody></table></div><p class="px-leg"><span>적게</span><i></i><span>많이</span></p>${recBox(C)}</div>`;
  }
  function recBox(C) {   // ⑦ 비슷한 거래처가 사는데 이 거래처는 안 사는 품목
    if (S.biz == null) return `<div class="px-card px-rec"><h4><span class="px-n">7</span>권할 품목</h4><p class="px-mu">위 표에서 거래처 이름을 누르면, 비슷한 곳은 사는데 그 거래처는 안 사는 품목을 알려 드려요</p></div>`;
    const vec = {}; C.R.forEach(r => { (vec[r[1]] = vec[r[1]] || {})[r[2]] = (vec[r[1]][r[2]] || 0) + r[5]; });
    const me = vec[S.biz] || {}, nm = v => Math.sqrt(Object.values(v).reduce((s, x) => s + x * x, 0)) || 1;
    const sim = Object.keys(vec).map(Number).filter(b => b !== S.biz).map(b => { let d = 0; Object.keys(me).forEach(i => { d += (me[i] || 0) * (vec[b][i] || 0); }); return { b, s: d / nm(me) / nm(vec[b]) }; }).sort((x, y) => y.s - x.s).slice(0, 5);
    const cnt = {}; sim.forEach(({ b }) => Object.keys(vec[b]).forEach(i => { if (!me[i]) cnt[i] = (cnt[i] || 0) + 1; }));
    const L = Object.keys(cnt).map(i => ({ i: +i, n: cnt[i] })).filter(x => x.n >= 2).sort((x, y) => y.n - x.n).slice(0, 6);
    return `<div class="px-card px-rec"><h4><span class="px-n">7</span>${esc(C.B[S.biz])}에 권할 품목 <small>비슷하게 사는 ${sim.length}곳(${sim.slice(0, 3).map(x => esc(C.B[x.b])).join(' · ')}…) 기준</small></h4>${L.length ? `<div class="px-chips">${L.map(x => `<button type="button" class="px-chip" data-px="it" data-i="${x.i}">${esc(C.I[x.i].n)} · ${sim.length}곳 중 ${x.n}곳</button>`).join('')}</div>` : '<p class="px-mu">비슷한 곳이 사는 품목은 이미 다 사고 있어요 👍</p>'}</div>`;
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
    return `<div class="px-rxw"><section class="px-rx" aria-label="${title}"><div class="px-rail" role="tablist" aria-label="${title}">${L.map(x => `<button type="button" role="tab" data-px="rx" data-g="${id}" data-k="${x[0]}" aria-selected="${x[0] === k}" class="${x[0] === k ? 'on' : ''}">${RI[x[2]] || ''}<b>${x[1]}</b>${x[3] != null && x[3] !== '' ? `<em class="${x[5] || ''}">${x[3]}</em>` : ''}</button>`).join('')}</div><div class="px-rp" role="tabpanel">${cur[4]()}</div></section></div>`;
  }
  const two = (...h) => `<div class="px-two">${h.join('')}</div>`;
  function render() {
    if (!S.d) { root.innerHTML = `<div class="px-h"><h2>품목 · 거래처 분석</h2></div><p class="px-mu" style="margin-top:8px">${S.err ? '자료를 불러오지 못했어요: ' + esc(S.err) + ' <button type="button" class="px-btn" data-px="re">다시 해 보기</button>' : '자료를 불러오는 중…'}</p>`; return; }
    const C = calc();
    const has = C.it.filter(t => t.nn);
    if (S.item == null || !C.it[S.item] || !C.it[S.item].nn) S.item = has.length ? has.slice().sort((x, y) => (S.m === 'q' ? y.a - x.a : y.v - x.v))[0].i : null;
    const t = S.item != null ? C.it[S.item] : null;
    if (t && (S.opt >= t.o.length)) S.opt = -1;
    const X = t ? detail(C) : null;
    const head = `<div class="px-h"><h2>품목 · 거래처 분석</h2><span class="px-sub">${md(C.P.a)} ~ ${md(C.P.b)} · 위 달력 기간 · 판매 ${nf(C.R.length)}줄</span>${S.d.sample ? '<span class="px-smp" title="진짜 판매 내역을 받으면 바뀌어요">예시 자료 · 진짜 판매 내역이 오면 바뀌어요</span>' : ''}
<div class="px-tools"><div class="px-seg" role="group" aria-label="무엇으로 볼까요"><span class="px-n" style="margin:0 4px 0 6px;align-self:center">3</span>${['q', 'a', 'n'].map(k => `<button type="button" data-px="m" data-k="${k}" aria-pressed="${S.m === k}" title="${MT[k][1]}">${MT[k][0]}</button>`).join('')}</div>
<button type="button" class="px-btn" data-px="xl" title="기간 안 품목 · 거래처별 수량 · 금액 · 몫을 엑셀(CSV)로 받아요">${IC.x}<span>엑셀</span></button><button type="button" class="px-btn" data-px="img" title="고른 품목의 거래처 몫을 그림으로 복사해요">${IC.i}<span>이미지</span></button><span class="px-n" title="엑셀 · 이미지">20</span></div></div>
<p class="px-msg" role="status">${esc(S.msg)}</p>`;
    if (!has.length) { root.innerHTML = head + '<p class="px-mu" style="margin-top:12px">고른 기간에 판매 자료가 없어요. 위 달력에서 다른 기간을 골라 주세요.</p>'; return; }
    const side = `<div class="px-side"><label class="px-q"><span class="sr" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">품목 찾기</span>${IC.s}<input type="search" data-px="q" placeholder="품목 찾기 (예: 로즈 · ㄹㅈㅁㄹ)" value="${esc(S.q)}" autocomplete="off"></label>
<div class="px-list${S.all || S.q ? '' : ' short'}" role="group" aria-label="품목 목록 · ${S.m === 'q' ? '금액 순' : MT[S.m][1]}">${itemList(C)}</div>${has.length > 5 && !S.q ? `<button type="button" class="px-more mob" data-px="all">${S.all ? '접기 ▴' : `품목 ${has.length}개 다 보기 ▾`}</button>` : ''}
<p class="px-mu" style="padding:0 6px"><span class="px-tag t-warn">⚠ 한 곳 N%</span> 한 거래처가 절반 넘게 가져가는 품목 <span class="px-n" style="height:18px;min-width:18px;font-size:11px">5</span> · ↑↓ 앞 절반보다 뒤 절반${S.m === 'q' ? ' · 수량으로 볼 때 목록은 금액 순이에요 (꽃은 팩, 생잎은 g, 자스민잎은 잎이라서)' : ''}</p></div>`;
    const main = !t ? '' : `<div class="px-main"><div class="px-top"><h3>${esc(t.n)}</h3><div class="px-kpi"><span><b>${nf(X.totQ)}</b>${t.u}</span><span><b>${won(X.totA)}</b>원</span><span><b>${X.L.length}</b>곳</span><span><b>${X.R.length}</b>번 주문</span></div></div>
${t.o.length > 1 ? `<div class="px-chips" role="group" aria-label="옵션"><span class="px-n" style="align-self:center">2</span><button type="button" class="px-chip" data-px="opt" data-o="-1" aria-pressed="${S.opt < 0}">옵션 전체</button>${t.o.map((o, k) => `<button type="button" class="px-chip" data-px="opt" data-o="${k}" aria-pressed="${S.opt === k}">${esc(o)}</button>`).join('')}</div>` : ''}
${X.L.length ? (() => { const K = cards(C, t, X), lowN = X.L.filter(o => Object.keys(o.pr).some(u => X.med && +u < X.med * .85)).length + X.zero.length; return rail('prod', '품목 자세히', [
      ['sh', '누가 얼마나 가져갔나', 'users', X.L.length + '곳', () => shareCard(C, t, X)],
      ['fl', '거래처 흐름', 'trend', X.lost.length ? '끊김 ' + X.lost.length : '', () => two(K[0], K[1]), 'w'],
      ['mn', '돈 확인', 'coin', lowN ? '⚠ ' + lowN : '', () => K[3], 'w'],
      ['wd', '언제 많이 팔리나', 'cal', '', () => K[2]],
      ['sp', '출고 · 다음 주 필요량', 'truck', '', () => K[5]],
      ['co', '같이 사는 품목', 'link', '', () => K[4]]]); })() : '<p class="px-mu">이 옵션은 고른 기간에 판매가 없어요</p>'}</div>`;
    const act = document.activeElement, keep = act && root.contains(act) && act.dataset ? (act.dataset.px || '') + '|' + (act.dataset.i || '') + '|' + (act.dataset.b || '') + '|' + (act.dataset.k || '') + '|' + (act.dataset.o || '') : null;
    root.innerHTML = head + `<div class="px-g">${side}${main}</div>` + heat(C);
    if (keep) { const [p, i, b, k, o] = keep.split('|'); const sel = `[data-px="${p}"]` + (i ? `[data-i="${i}"]` : '') + (b ? `[data-b="${b}"]` : '') + (k ? `[data-k="${k}"]` : '') + (o ? `[data-o="${o}"]` : ''); const f = root.querySelector(sel); if (f) f.focus({ preventScroll: true }); }
  }
  function listOnly() { const C = calc(), L = root.querySelector('.px-list'); if (!L) return; L.innerHTML = itemList(C); L.classList.toggle('short', !(S.all || S.q)); const mb = root.querySelector('.px-more.mob'); if (mb) mb.hidden = !!S.q; }

  // ---------- 엑셀 · 이미지 ----------
  function csv() {
    const C = calc(), rows = [['품목', '거래처', '수량', '단위', '금액(원)', '주문 횟수', '품목 안 몫(%)']];
    C.it.filter(t => t.nn).sort((x, y) => y.a - x.a).forEach(t => {
      const by = {}; C.R.forEach(r => { if (r[2] !== t.i) return; const o = by[r[1]] || (by[r[1]] = { q: 0, a: 0, n: 0 }); o.q += r[4]; o.a += r[5]; o.n++; });
      const vv = o => S.m === 'a' ? o.a : S.m === 'n' ? o.n : o.q, tot = Object.values(by).reduce((s, o) => s + vv(o), 0);
      Object.keys(by).sort((x, y) => by[y].a - by[x].a).forEach(b => { const o = by[b], v = vv(o); rows.push([t.n, C.B[b], o.q, t.u, o.a, o.n, pc(v, tot)]); });
    });
    const txt = '﻿' + rows.map(r => r.map(c => /[",\n]/.test(String(c)) ? '"' + String(c).replace(/"/g, '""') + '"' : c).join(',')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' }));
    a.download = `허브다섯메_품목별거래처_${C.P.a.slice(5)}~${C.P.b.slice(5)}.csv`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    say('엑셀 파일을 내려받았어요 (' + (rows.length - 1) + '줄)');
  }
  function image() {
    const C = calc(); if (S.item == null) return; const t = C.it[S.item], X = detail(C), L = X.L.slice(0, 8), rest = X.L.slice(8);
    const W = 760, H = 150 + (L.length + (rest.length ? 1 : 0)) * 46 + 40, cv = document.createElement('canvas'), k = 2; cv.width = W * k; cv.height = H * k;
    const g = cv.getContext('2d'); g.scale(k, k); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    const F = w => `${w} 15px "IBM Plex Sans KR","Noto Sans KR","Apple SD Gothic Neo",sans-serif`;
    g.fillStyle = '#1C2633'; g.font = F(800).replace('15px', '26px'); g.fillText(t.n + (S.opt >= 0 ? ' · ' + t.o[S.opt] : ''), 28, 48);
    g.font = F(500); g.fillStyle = '#4B5768'; g.fillText(`${md(C.P.a)} ~ ${md(C.P.b)} · ${MT[S.m][0]} 기준 · ${nf(X.totQ)}${t.u} · ${won(X.totA)}원 · ${X.L.length}곳${S.d.sample ? ' · 예시 자료' : ''}`, 28, 78);
    let x = 28; X.L.slice(0, 5).forEach((o, i) => { const w = (W - 56) * o.v / X.tot; g.fillStyle = SH[i]; g.fillRect(x, 96, w, 18); x += w; }); g.fillStyle = '#C9D2DC'; g.fillRect(x, 96, W - 28 - x, 18);
    let y = 150; const row = (nm, q, p, c) => { g.fillStyle = c; g.fillRect(28, y - 13, 12, 12); g.fillStyle = '#1C2633'; g.font = F(700); g.fillText(nm, 50, y); g.font = F(600); g.fillStyle = '#4B5768'; const qs = q; g.fillText(qs, W - 160 - g.measureText(qs).width, y); g.fillStyle = '#2F6FA8'; g.font = F(800); g.fillText(p, W - 28 - g.measureText(p).width, y); g.strokeStyle = '#EEF3F8'; g.beginPath(); g.moveTo(28, y + 18); g.lineTo(W - 28, y + 18); g.stroke(); y += 46; };
    L.forEach((o, i) => row(C.B[o.b], nf(o.q) + t.u + ' · ' + won(o.a) + '원', pc(o.v, X.tot) + '%', SH[i] || '#C9D2DC'));
    if (rest.length) row(`그 밖의 ${rest.length}곳`, nf(rest.reduce((s, o) => s + o.q, 0)) + t.u, pc(rest.reduce((s, o) => s + o.v, 0), X.tot) + '%', '#C9D2DC');
    g.font = F(500).replace('15px', '12px'); g.fillStyle = '#8693A3'; g.fillText('허브다섯메 ERP · 제품통계', 28, H - 16);
    cv.toBlob(async b => { try { if (navigator.clipboard && window.ClipboardItem) { await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]); say('그림을 복사했어요 · 카톡 창에 붙여 넣으면 돼요'); return; } } catch (e) {}
      const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${t.n}_거래처몫.png`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); say('그림 파일을 내려받았어요'); }, 'image/png');
  }
  let mt = 0; const say = m => { S.msg = m; const e = root.querySelector('.px-msg'); if (e) e.textContent = m; clearTimeout(mt); mt = setTimeout(() => { S.msg = ''; const e2 = root.querySelector('.px-msg'); if (e2) e2.textContent = ''; }, 4000); };

  // ---------- 누르기 ----------
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-px]'); if (!b || b.tagName === 'INPUT') return; const k = b.dataset.px;
    if (k === 'it') { S.item = +b.dataset.i; S.opt = -1; S.rest = false; render(); if (b.closest('.px-hm, .px-rec')) { const m = root.querySelector('.px-top'); if (m) m.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }
    else if (k === 'cell') { S.item = +b.dataset.i; S.biz = +b.dataset.b; S.opt = -1; render(); const m = root.querySelector('.px-top'); if (m) m.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    else if (k === 'biz') { S.biz = S.biz === +b.dataset.b ? null : +b.dataset.b; render(); }
    else if (k === 'rx') { try { localStorage.setItem(RK(b.dataset.g), b.dataset.k); } catch (x) {} render(); const f = root.querySelector(`[data-px="rx"][data-k="${b.dataset.k}"]`); if (f) f.focus({ preventScroll: true }); }
    else if (k === 'm') { S.m = b.dataset.k; render(); }
    else if (k === 'opt') { S.opt = +b.dataset.o; render(); }
    else if (k === 'rest') { S.rest = !S.rest; render(); }
    else if (k === 'all') { S.all = !S.all; render(); }
    else if (k === 'hm') { S.hmAll = !S.hmAll; render(); }
    else if (k === 'xl') csv();
    else if (k === 'img') image();
    else if (k === 're') load();
  });
  root.addEventListener('input', e => { if (e.target.dataset.px === 'q') { S.q = e.target.value; listOnly(); } });   // 칠 때는 목록만 (한글 조합이 안 끊겨요)
  root.addEventListener('keydown', e => {
    if (e.target.dataset.px !== 'q') return;
    const its = [...root.querySelectorAll('.px-list .px-it')];
    if (e.key === 'Enter') { e.preventDefault(); if (its[0]) its[0].click(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); if (its[0]) its[0].focus(); }
    else if (e.key === 'Escape' && S.q) { e.preventDefault(); e.stopPropagation(); S.q = ''; e.target.value = ''; listOnly(); }
  });
  root.addEventListener('keydown', e => { const it = e.target.closest && e.target.closest('.px-list .px-it'); if (!it || !/Arrow(Up|Down)/.test(e.key)) return; e.preventDefault();
    const its = [...root.querySelectorAll('.px-list .px-it')].filter(x => x.offsetParent), i = its.indexOf(it), n = its[i + (e.key === 'ArrowDown' ? 1 : -1)];
    if (n) n.focus(); else if (e.key === 'ArrowUp') { const q = root.querySelector('[data-px="q"]'); if (q) q.focus(); } });

  // ---------- 자료 · 붙이기 ----------
  async function load() { S.err = ''; render(); try { const r = await fetch(SRC + '?t=' + Date.now(), { cache: 'no-cache' }); if (!r.ok) throw new Error(r.status); S.d = await r.json(); } catch (e) { S.err = String(e && e.message || e); } render(); }
  let started = false, q = 0;
  function tick() { q = 0; const sl = document.querySelector(SLOT); if (!sl) return;
    if (root.parentNode !== sl) sl.appendChild(root);
    if (!started) { started = true; load(); return; }
    if (S.d) { const p = period(), key = p.a + '|' + p.b; if (key !== S.key) { S.key = key; render(); } } }
  const boot = () => { document.head.appendChild(st); new MutationObserver(() => { if (!q) q = requestAnimationFrame(tick); }).observe(document.body, { childList: true, subtree: true, characterData: true }); tick(); setInterval(() => { if (!document.hidden && root.isConnected) tick(); }, 700); };   // 달력 글자만 바뀌어도 따라가요
  if (document.body) boot(); else document.addEventListener('DOMContentLoaded', boot);
})();
