  // ---------- 👁 미리보기 — 후보를 누르면 앱 화면에 '이렇게 생길 거예요' 모양을 끼워 넣어요 ----------
  //   모양만이에요: 예시 숫자 · 예시 거래처로 그린 칸이고, 저장 · 계산은 안 해요. 켠 목록은 이 브라우저에만(localStorage).
  const PVS = (window.WISH_PVS || {})[W.app] || {};
  const PV_LS = LS + ':pv';
  let pvSet = new Set((lsGet(PV_LS) || []).filter(k => { const [r, i] = k.split(':'); return W.tabs[r] && W.tabs[r].items[+i] != null; }));
  let pvNew = null;   // 방금 켠 것 → 그 칸으로 내려가 반짝
  const pvKey = (r, i) => r + ':' + i;
  const pvHas = (r, i) => pvSet.has(pvKey(r, i));
  const pvSpec = (r, i) => { let s = (PVS[r] || [])[i]; if (Array.isArray(s)) s = { p: s }; return s || { p: [{ k: 'note', x: `이 자리에 '${W.tabs[r].items[i]}' 기능이 들어가요.` }] }; };
  const firstTab = Object.keys(W.tabs).find(k => k[0] !== '_') || 'home';
  const pvTab = (r, i) => { const s = pvSpec(r, i); return s.t || (r[0] === '_' ? (W.tabs.home ? 'home' : firstTab) : r); };
  const pvSave = () => lsSet(PV_LS, [...pvSet]);
  function pvToggle(r, i) {
    const k = pvKey(r, i);
    if (pvSet.has(k)) { pvSet.delete(k); pvNew = null; } else { pvSet.add(k); pvNew = k; }
    pvSave();
    const tt = pvTab(r, i);
    if (pvNew && route() !== tt && !/^theme/.test(pvSpec(r, i).at || '')) { pvNav = true; location.hash = '#/' + tt; }
    pvRun(true);
  }
  let pvNav = false;
  const pvAll = () => { pvSet.clear(); pvSave(); pvRun(true); };

  // 칸 모양 그리기 — 종류(k)마다
  const tn = t => ({ ok: '#1E8E5A', warn: '#B86E00', bad: '#D64545', info: '#2F6FAE', mute: '#6B778C' })[t] || '';
  const fm = v => typeof v === 'number' ? v.toLocaleString('ko-KR') : esc(v == null ? '' : v);
  const ICON = { leaf: '<path d="M5 19c0-8 6-14 14-14 0 8-6 14-14 14zM5 19l7-7"/>' };
  const PART = {
    note: d => `<div class="wpv-note ${d.tone || 'info'}">${d.ic ? `<b class="ic">${esc(d.ic)}</b>` : ''}<div>${d.ti ? `<b>${esc(d.ti)}</b> ` : ''}${esc(d.x)}</div>${d.b ? `<button class="wpv-b sm">${esc(d.b)}</button>` : ''}</div>`,
    kpi: d => `<div class="wpv-kpi">${d.v.map(([l, v, s, t]) => `<div><small>${esc(l)}</small><b style="color:${tn(t)}">${fm(v)}</b>${s ? `<em style="color:${tn(t && t !== 'info' ? t : '')}">${esc(s)}</em>` : ''}</div>`).join('')}</div>`,
    list: d => `${d.h ? `<div class="wpv-h">${esc(d.h)}</div>` : ''}<div class="wpv-list${d.drag ? ' drag' : ''}">${d.r.map(([a, b, c, t, ic]) => `<div class="wpv-li">${d.drag ? '<i class="hd">⋮⋮</i>' : ''}${d.ck ? '<input type="checkbox" class="wpv-ck">' : ''}${ic ? `<span class="wpv-ic">${esc(ic)}</span>` : ''}<div class="m"><b>${esc(a)}</b>${b ? `<small>${esc(b)}</small>` : ''}</div>${c != null && c !== '' ? `<span class="r ${t ? 'tg' : ''}" style="${t ? `color:${tn(t)};background:${tn(t)}14` : ''}">${fm(c)}</span>` : ''}${d.go ? `<button class="wpv-b sm ${d.go2 ? 'ghost' : ''}">${esc(d.go)}</button>` : ''}</div>`).join('')}</div>`,
    bars: d => { const mx = Math.max(...d.r.map(x => x[1])) || 1; return `${d.h ? `<div class="wpv-h">${esc(d.h)}</div>` : ''}<div class="wpv-bars">${d.r.map(([l, v, t]) => `<div class="br"><span class="l">${esc(l)}</span><span class="tr"><i style="width:${Math.max(3, v / mx * 100)}%;${t ? `background:${tn(t)}` : ''}"></i></span><b>${fm(v)}${esc(d.u || '')}</b></div>`).join('')}</div>`; },
    cols: d => {
      const mx = Math.max(...d.r.flatMap(x => [x[1], x[2] || 0])) || 1, n = d.r.length, w = 100 / n;
      return `${d.h ? `<div class="wpv-h">${esc(d.h)}</div>` : ''}<svg class="wpv-svg" viewBox="0 0 100 46" preserveAspectRatio="none">${d.r.map(([l, v, v2], i) => `${v2 != null ? `<rect x="${i * w + w * .14}" y="${40 - v2 / mx * 36}" width="${w * .34}" height="${v2 / mx * 36}" rx=".6" fill="#C7D3E3"/>` : ''}<rect class="${d.hi === i ? 'hi' : ''}" x="${i * w + w * (v2 != null ? .5 : .2)}" y="${40 - v / mx * 36}" width="${w * (v2 != null ? .34 : .6)}" height="${v / mx * 36}" rx=".6" fill="${d.hi === i ? '#F2A900' : '#2F6FAE'}"><title>${esc(l)} ${fm(v)}${esc(d.u || '')}</title></rect>`).join('')}<line x1="0" y1="40" x2="100" y2="40" stroke="#D5DDE8" stroke-width=".3"/></svg>
      <div class="wpv-ax">${d.r.map(x => `<span>${esc(x[0])}</span>`).join('')}</div>${d.lg ? `<div class="wpv-lg">${d.lg.map((x, i) => `<span><i style="background:${i ? '#C7D3E3' : '#2F6FAE'}"></i>${esc(x)}</span>`).join('')}</div>` : ''}`;
    },
    line: d => {
      const all = [...d.v, ...(d.v2 || [])], mx = Math.max(...all), mn = Math.min(0, ...all), n = d.v.length - 1 || 1;
      const pt = a => a.map((v, i) => `${(i / n * 100).toFixed(1)},${(40 - (v - mn) / ((mx - mn) || 1) * 36).toFixed(1)}`).join(' ');
      return `${d.h ? `<div class="wpv-h">${esc(d.h)}</div>` : ''}<svg class="wpv-svg" viewBox="0 0 100 46" preserveAspectRatio="none">${d.band ? `<rect x="${d.band[0] / n * 100}" y="0" width="${(d.band[1] - d.band[0]) / n * 100}" height="40" fill="#2F6FAE" opacity=".08"/>` : ''}${d.v2 ? `<polyline points="${pt(d.v2)}" fill="none" stroke="#9AA9BF" stroke-width=".7" stroke-dasharray="1.6 1.2" vector-effect="non-scaling-stroke"/>` : ''}<polyline points="0,40 ${pt(d.v)} 100,40" fill="#2F6FAE" opacity=".1"/><polyline points="${pt(d.v)}" fill="none" stroke="#2F6FAE" stroke-width="2" vector-effect="non-scaling-stroke"/>${(d.mk || []).map(i => `<circle cx="${i / n * 100}" cy="${40 - (d.v[i] - mn) / ((mx - mn) || 1) * 36}" r="1.6" fill="#D64545"/>`).join('')}</svg>
      ${d.l ? `<div class="wpv-ax">${d.l.map(x => `<span>${esc(x)}</span>`).join('')}</div>` : ''}${d.lg ? `<div class="wpv-lg">${d.lg.map((x, i) => `<span><i style="background:${i ? '#9AA9BF' : '#2F6FAE'}"></i>${esc(x)}</span>`).join('')}</div>` : ''}`;
    },
    donut: d => {
      const C = ['#2F6FAE', '#F2A900', '#1E8E5A', '#D64545', '#7C5CC4', '#9AA9BF'], s = d.r.reduce((a, x) => a + x[1], 0) || 1; let o = 25;
      return `<div class="wpv-donut"><svg viewBox="0 0 42 42">${d.r.map(([, v], i) => { const p = v / s * 100, c = `<circle cx="21" cy="21" r="15.9" fill="none" stroke="${C[i % 6]}" stroke-width="6" stroke-dasharray="${p} ${100 - p}" stroke-dashoffset="${o}"/>`; o -= p; return c; }).join('')}${d.c ? `<text x="21" y="23" text-anchor="middle" font-size="6" font-weight="700" fill="#1A2333">${esc(d.c)}</text>` : ''}</svg><div class="wpv-lg col">${d.r.map(([l, v], i) => `<span><i style="background:${C[i % 6]}"></i>${esc(l)} <b>${Math.round(v / s * 100)}%</b></span>`).join('')}</div></div>`;
    },
    table: d => `${d.h ? `<div class="wpv-h">${esc(d.h)}</div>` : ''}<div class="wpv-tw"><table class="wpv-t"><thead><tr>${d.c.map((x, i) => `<th class="${d.sort === i ? 'so' : ''}">${esc(x)}${d.sort === i ? ' ▼' : ''}</th>`).join('')}</tr></thead><tbody>${d.r.map((row, ri) => `<tr class="${(d.hi || []).includes(ri) ? 'hi' : ''}${(d.dim || []).includes(ri) ? ' dim' : ''}">${row.map((x, i) => `<td class="${typeof x === 'number' ? 'n' : ''}">${d.mark && typeof x === 'string' && x.includes(d.mark) ? esc(x).split(esc(d.mark)).join(`<mark>${esc(d.mark)}</mark>`) : fm(x)}</td>`).join('')}</tr>`).join('')}</tbody>${d.f ? `<tfoot><tr>${d.f.map(x => `<td class="${typeof x === 'number' ? 'n' : ''}">${fm(x)}</td>`).join('')}</tr></tfoot>` : ''}</table></div>`,
    chips: d => `${d.h ? `<div class="wpv-h">${esc(d.h)}</div>` : ''}<div class="wpv-chips">${d.c.map((x, i) => `<button class="wpv-chip ${(Array.isArray(d.on) ? d.on.includes(i) : d.on === i) ? 'on' : ''}">${esc(x)}</button>`).join('')}</div>`,
    btns: d => `<div class="wpv-btns">${d.b.map((x, i) => `<button class="wpv-b ${i ? 'ghost' : ''}">${esc(x)}</button>`).join('')}</div>`,
    form: d => `<div class="wpv-form">${d.f.map(([l, v, ty]) => `<label><span>${esc(l)}</span>${ty === 'area' ? `<textarea rows="2">${esc(v)}</textarea>` : ty === 'sel' ? `<select>${String(v).split('|').map(o => `<option>${esc(o)}</option>`).join('')}</select>` : `<input type="${ty === 'pw' ? 'password' : 'text'}" value="${esc(v)}">`}</label>`).join('')}${d.b ? `<div class="wpv-btns"><button class="wpv-b">${esc(d.b)}</button></div>` : ''}</div>`,
    toggles: d => `<div class="wpv-tg">${d.r.map(([l, on, s]) => `<div class="row"><div class="m"><b>${esc(l)}</b>${s ? `<small>${esc(s)}</small>` : ''}</div><button class="wpv-sw ${on ? 'on' : ''}" role="switch" aria-checked="${!!on}"><i></i></button></div>`).join('')}</div>`,
    steps: d => `<div class="wpv-steps">${d.s.map((x, i) => `<div class="${i < d.at ? 'done' : i === d.at ? 'now' : ''}"><i>${i < d.at ? '✓' : i + 1}</i><span>${esc(x)}</span></div>`).join('')}</div>`,
    cal: d => {
      const days = d.days || 31, st = d.st || 0, hd = ['월', '화', '수', '목', '금', '토', '일'];
      return `<div class="wpv-h">${esc(d.m || '2026년 12월')}</div><div class="wpv-cal">${hd.map(x => `<b>${x}</b>`).join('')}${Array(st).fill('<span></span>').join('')}${Array.from({ length: days }, (_, i) => { const m = (d.mk || {})[i + 1]; return `<span class="${m ? 'mk ' + m : ''}${d.today === i + 1 ? ' td' : ''}">${i + 1}</span>`; }).join('')}</div>${d.lg ? `<div class="wpv-lg">${d.lg.map(([t, x]) => `<span><i class="${t}"></i>${esc(x)}</span>`).join('')}</div>` : ''}`;
    },
    push: d => `<div class="wpv-push"><div class="top"><span class="ap">${esc(d.ap || W.title)}</span><span>${esc(d.tm || '방금')}</span></div><b>${esc(d.ti)}</b><div>${esc(d.x)}</div></div>`,
    timer: d => `<div class="wpv-timer" data-sec="${d.sec}"><small>${esc(d.x)}</small><b>--:--:--</b>${d.s ? `<em>${esc(d.s)}</em>` : ''}</div>`,
    heat: d => { const mx = Math.max(...d.v.flat()) || 1; return `${d.h ? `<div class="wpv-h">${esc(d.h)}</div>` : ''}<div class="wpv-heat" style="grid-template-columns:auto repeat(${d.cols.length},1fr)"><span></span>${d.cols.map(c => `<b>${esc(c)}</b>`).join('')}${d.rows.map((r, ri) => `<b class="rl">${esc(r)}</b>${d.v[ri].map(v => `<i style="background:rgba(47,111,174,${(.08 + v / mx * .85).toFixed(2)})" title="${fm(v)}"></i>`).join('')}`).join('')}</div>`; },
    search: d => `<div class="wpv-search"><span>⌕</span><input value="${esc(d.q || '')}" placeholder="${esc(d.ph || '검색')}"></div>${d.r ? PART.list({ r: d.r }) : ''}`,
    prog: d => `<div class="wpv-prog"><div class="t"><b>${esc(d.l)}</b><span>${esc(d.s || d.p + '%')}</span></div><div class="tr"><i style="width:${Math.min(100, d.p)}%;${d.t ? `background:${tn(d.t)}` : ''}"></i>${d.goal ? `<em style="left:${d.goal}%"></em>` : ''}</div></div>`,
    kv: d => `<div class="wpv-kv">${d.r.map(([k, v, t]) => `<div><span>${esc(k)}</span><b style="color:${tn(t)}">${fm(v)}</b></div>`).join('')}</div>`,
    tiles: d => `<div class="wpv-tiles">${d.r.map(([ic, l, s]) => `<button class="wpv-tile"><span class="ic">${esc(ic)}</span><b>${esc(l)}</b>${s ? `<small>${esc(s)}</small>` : ''}</button>`).join('')}</div>`,
    img: d => `<div class="wpv-imgs">${Array.from({ length: d.n || 1 }, (_, i) => `<div class="wpv-img ${i === 0 && d.n > 1 ? 'big' : ''}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4">${ICON.leaf}</svg>${i === 0 && d.x ? `<span>${esc(d.x)}</span>` : ''}${d.nav && i === 0 ? '<button class="pv l">‹</button><button class="pv r">›</button>' : ''}</div>`).join('')}</div>`,
    qr: d => `<div class="wpv-qr"><svg viewBox="0 0 21 21">${Array.from({ length: 441 }, (_, i) => { const x = i % 21, y = i / 21 | 0, f = (x < 7 && y < 7) || (x > 13 && y < 7) || (x < 7 && y > 13), on = f ? (Math.max(Math.abs(x % 14 - 3), Math.abs(y % 14 - 3)) % 2 === 1 ? 0 : 1) : ((x * 7 + y * 13 + x * y) % 3 === 0); return on ? `<rect x="${x}" y="${y}" width="1" height="1"/>` : ''; }).join('')}</svg><div><b>${esc(d.ti)}</b><small>${esc(d.x || '')}</small></div></div>`,
    keys: d => `<div class="wpv-keys">${d.r.map(([k, l]) => `<div><kbd>${esc(k)}</kbd><span>${esc(l)}</span></div>`).join('')}</div>`,
    diff: d => `<div class="wpv-diff">${d.r.map(([w, a, b, c]) => `<div><small>${esc(w)}</small><span><s>${esc(a)}</s> → <b>${esc(b)}</b></span>${c ? `<em>${esc(c)}</em>` : ''}</div>`).join('')}</div>`,
    text: d => `<p class="wpv-p">${esc(d.x)}</p>`,
    flow: d => `<div class="wpv-flow">${d.r.map((x, i) => `${i ? '<i>→</i>' : ''}<span class="${i === d.at ? 'on' : ''}">${esc(x)}</span>`).join('')}</div>`,
  };
  const pvCard = (r, i, s) => `<section class="wpv-card${s.wide ? ' wide' : ''}" data-pv="${pvKey(r, i)}"><div class="wpv-top"><span class="wpv-tag">👁 미리보기</span><b>${esc(s.ti || W.tabs[r].items[i])}</b>${r[0] === '_' ? `<span class="wpv-from">${esc(W.tabs[r].name)}</span>` : ''}<button class="wpv-x" data-pvx="${pvKey(r, i)}" aria-label="미리보기 끄기" title="미리보기 끄기">✕</button></div><div class="wpv-body">${s.p.map(p => (PART[p.k] || PART.note)(p)).join('')}</div></section>`;

  // 화면에 붙이기 — 앱이 화면을 다시 그리면(탭 바꿈 등) 다시 붙여요
  let pvRaf = 0;
  function pvRun(force) {
    if (!force) { if (!pvRaf) pvRaf = requestAnimationFrame(() => { pvRaf = 0; pvRun(true); }); return; }
    const r = route(), main = document.querySelector('main'), de = document.documentElement;
    const on = [...pvSet].map(k => { const [rr, ii] = k.split(':'); return { k, r: rr, i: +ii, s: pvSpec(rr, +ii) }; });
    // 화면 전체 모양(어두운 화면 · 큰 글씨 등)은 어느 탭에서나
    ['dark', 'big', 'mon'].forEach(t => de.classList.toggle('wpv-' + t, on.some(o => o.s.at === 'theme:' + t)));
    const here = on.filter(o => r && pvTab(o.r, o.i) === r);
    const top = here.filter(o => !o.s.at || /^(top|theme)/.test(o.s.at)), flo = here.filter(o => o.s.at === 'float');
    // 메뉴에 점(새 소식 등)
    document.querySelectorAll('.wpv-dot').forEach(x => { if (!on.some(o => o.s.dot && ('#/' + o.s.dot) === x.parentElement.getAttribute('href'))) x.remove(); });
    on.filter(o => o.s.dot).forEach(o => document.querySelectorAll(`a[href="#/${o.s.dot}"]`).forEach(a => { if (!a.querySelector('.wpv-dot')) a.insertAdjacentHTML('beforeend', `<span class="wpv-dot">${esc(o.s.dotx || 'N')}</span>`); }));
    if (main) {
      let z = main.querySelector(':scope > .wpv-zone'); const sig = top.map(o => o.k).join(',');
      if (!top.length) { if (z) z.remove(); }
      else if (!z || z.dataset.sig !== sig) {
        if (!z) { z = document.createElement('div'); z.className = 'wpv-zone'; const h = main.firstElementChild; h && h !== z ? h.after(z) : main.prepend(z); }
        z.dataset.sig = sig; z.innerHTML = top.map(o => pvCard(o.r, o.i, o.s)).join('');
      }
    }
    let f = document.querySelector('body > .wpv-float'); const fsig = flo.map(o => o.k).join(',');
    if (!flo.length) { if (f) f.remove(); }
    else if (!f || f.dataset.sig !== fsig) { if (!f) { f = document.createElement('div'); f.className = 'wpv-float'; document.body.appendChild(f); } f.dataset.sig = fsig; f.innerHTML = flo.map(o => pvCard(o.r, o.i, o.s)).join(''); }
    pvTimers();
    if (pvNew) { const el = document.querySelector(`[data-pv="${pvNew}"]`); if (el) { pvNew = null; el.classList.add('wpv-new'); el.scrollIntoView({ block: 'start', behavior: 'smooth' }); setTimeout(() => el.classList.remove('wpv-new'), 1600); } }
    if (open) pan.querySelectorAll('[data-w="eye"]').forEach(b => { const on2 = pvSet.has(b.dataset.k); b.classList.toggle('on', on2); b.setAttribute('aria-pressed', on2); });
    const pq = pan.querySelector('[data-w="pvoff"]'); if (pq) { pq.hidden = !pvSet.size; pq.querySelector('b').textContent = pvSet.size; }
  }
  function pvTimers() {
    document.querySelectorAll('.wpv-timer').forEach(t => {
      if (t._go) return; t._go = 1; const end = Date.now() + (+t.dataset.sec) * 1000, b = t.querySelector('b');
      const tick = () => { if (!t.isConnected) return; const s = Math.max(0, Math.round((end - Date.now()) / 1000)); b.textContent = [s / 3600 | 0, (s / 60 | 0) % 60, s % 60].map(x => String(x).padStart(2, '0')).join(':'); setTimeout(tick, 1000); };
      tick();
    });
  }
  // 미리보기 칸 안을 누르면 — 모양만 바뀌고, 진짜로는 아무것도 안 해요
  document.addEventListener('click', e => {
    const x = e.target.closest('[data-pvx]'); if (x) { e.preventDefault(); pvSet.delete(x.dataset.pvx); pvSave(); pvRun(true); return; }
    const c = e.target.closest('.wpv-card'); if (!c) return;
    const b = e.target.closest('button, a'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    if (b.classList.contains('wpv-chip')) { const multi = b.parentElement.querySelectorAll('.wpv-chip.on').length > 1; if (!multi) b.parentElement.querySelectorAll('.wpv-chip').forEach(y => y.classList.remove('on')); b.classList.toggle('on'); return; }
    if (b.classList.contains('wpv-sw')) { b.classList.toggle('on'); b.setAttribute('aria-checked', b.classList.contains('on')); return; }
    let t = c.querySelector('.wpv-toast'); if (!t) { t = document.createElement('div'); t.className = 'wpv-toast'; c.appendChild(t); }
    t.textContent = `미리보기예요 — '${b.textContent.trim().slice(0, 20)}'은(는) 아직 동작하지 않아요.`; t.classList.add('on'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 1800);
  }, true);
  document.addEventListener('submit', e => { if (e.target.closest('.wpv-card')) e.preventDefault(); }, true);
  // 미리보기 칸 안에서 치는 키는 앱 단축키로 안 가게
  ['keydown', 'keyup'].forEach(ev => document.addEventListener(ev, e => { if (e.target.closest && e.target.closest('.wpv-card') && e.key !== 'Escape') e.stopPropagation(); }, true));
  new MutationObserver(() => pvRun()).observe(document.getElementById('root') || document.body, { childList: true, subtree: true });
  addEventListener('hashchange', () => pvRun());
